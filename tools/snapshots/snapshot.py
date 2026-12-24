"""Offline, selected-file reference snapshots. Never writes to source paths."""
import argparse
import ctypes
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import unicodedata

BLOCK = 1024 * 1024
TEXT = set("gd gdshader gdshaderinc godot tscn tres uid import json csv txt stamp md svg gltf".split())
MEDIA = set("glb blend bin webp png jpg jpeg ogg ogv wav mp3 flac aiff aif m4a scn res bmp tga exr ttf otf".split())
PRIVATE = re.compile(
    r'(?:^|[._ -])(?:env|openai-env-path|tokens?|passwords?|secrets?|credentials?|'
    r'keys?|api[-_]?keys?|saves?\d*|savegames?|savedata|user[-_]?data|sessions?|'
    r'cookies?|private|export_presets|editor_settings)(?:[._ -]|$)', re.I)
SENSITIVE = re.compile(
    rb'-----BEGIN [A-Z ]*PRIVATE KEY-----|sk-[A-Za-z0-9_-]{20,}|'
    rb'(?i:(?:password|api[_-]?key|access[_-]?token|client[_-]?secret|authorization)'
    rb'["\x27]?\s*[:=]\s*["\x27]?[^\s"\x27,}]+)')
LABEL = re.compile(r'[a-z][a-z0-9_-]{0,39}')
CACHE = {".godot", ".git", "__pycache__", "node_modules", "logs", "build"}


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def relative(name):
    require(isinstance(name, str) and name and not name.startswith("/"), "invalid path")
    parts = name.split("/")
    require(all(p not in {"", ".", ".."} and not p.endswith((" ", "."))
                and not any(c in p for c in "\\:\x00\r\n") for p in parts), "unsafe path")
    return PurePosixPath(name)


def location(name):
    """Avoid symlinked ancestors, including a symlink passed as a root."""
    path = Path(name).absolute()
    require(".." not in path.parts and path.resolve() == path, "use a physical path without links")
    return path


def check_dir(name):
    root = location(name)
    require(root.is_dir(), "expected an existing directory")
    return root


def excluded(rel):
    for part in rel.parts[:-1]:
        if part.lower() in CACHE or PRIVATE.search(part) or (part.startswith(".") and part != ".asset-review"):
            return True
    name = rel.name
    if name.lower() in CACHE:
        return True
    if name in {".asset-review", ".gdignore"}:
        return False
    if name.startswith(".") and not (rel.parent.name == "gameplay-data" and name.endswith(".json")):
        return True
    # A key sound effect and a script describing game tokens are ordinary assets.
    # Keep save data, credentials and hidden configuration out of every root.
    if rel.suffix.lower() in {".wav", ".ogg", ".gd", ".gdshader", ".uid", ".svg", ".png", ".import"}:
        return bool(re.search(r"(?i)(^|[._ -])(secret|password|credential|api[_-]?key|save)[s0-9]*([._ -]|$)", name))
    return bool(PRIVATE.search(name))


def allowed(rel):
    return not excluded(rel) and (rel.name == ".gdignore" or rel.suffix.lower()[1:] in TEXT | MEDIA)


def signature(info):
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def classify(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) or stat.S_ISDIR(info.st_mode),
            "links and special files are not allowed")
    return info


def collect(root, rel, entries, materialized, skipped):
    relative(str(rel))
    path = root / rel
    info = classify(path)
    if excluded(rel):
        skipped.append(str(rel))
    elif stat.S_ISDIR(info.st_mode):
        for child in sorted(path.iterdir()):
            collect(root, rel / child.name, entries, materialized, skipped)
    elif allowed(rel):
        require(rel not in entries, "overlapping selections")
        entries[rel] = (signature(info), materialized)
    else:
        skipped.append(str(rel))


def digest(file, inspect=False):
    checksum = hashlib.sha256()
    tail = b""
    while chunk := file.read(BLOCK):
        checksum.update(chunk)
        if inspect:
            data = tail + chunk
            require(not SENSITIVE.search(data), f"possible credential in {file.name}")
            tail = data[-128:]
    return checksum.hexdigest()


def clone_file(source, dest):
    require(sys.platform == "darwin", "clone requires macOS and a same-volume APFS destination")
    libc = ctypes.CDLL(None, use_errno=True)
    # fclonefileat creates a fresh copy-on-write file or fails. Never fall back
    # to an unexpectedly large physical copy if the filesystem lacks support.
    fd = os.open(dest.parent, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        if libc.fclonefileat(source.fileno(), fd, os.fsencode(dest.name), 0) != 0:
            raise OSError(ctypes.get_errno(), "APFS clone unavailable")
    finally:
        os.close(fd)


def transfer(path, expected, dest=None, clone=False, inspect=False, match=None):
    require(location(path) == path and signature(classify(path)) == expected, "source changed")
    with open(path, "rb", opener=lambda p, flags: os.open(p, flags | os.O_NOFOLLOW)) as src:
        require(signature(os.fstat(src.fileno())) == expected, "source replaced")
        checksum = digest(src, inspect)
        require(match is None or checksum == match, f"file checksum mismatch: {path}")
        if dest:
            dest.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            if clone and expected[2] >= BLOCK:
                clone_file(src, dest)
            else:
                src.seek(0)
                with dest.open("xb") as dst:
                    while chunk := src.read(BLOCK):
                        dst.write(chunk)
            dest.chmod(0o600)
            with dest.open("rb") as dst:
                require(digest(dst) == checksum, "copy mismatch")
        require(signature(os.fstat(src.fileno())) == expected, "file changed during copy")
    return checksum


def create_output(name, roots):
    dest = location(name)
    require(not any(dest.is_relative_to(root) for root in roots), "output inside source")
    for ancestor in dest.parents:
        require(not (ancestor / "project.godot").exists() and not (ancestor / ".git").exists(),
                "private output must be outside game and repository directories")
    dest.mkdir(mode=0o700)
    return dest


def capture(args):
    roots = {"project": check_dir(args.project)}
    require(stat.S_ISREG(classify(roots["project"] / "project.godot").st_mode), "missing project descriptor")
    specs = [("project", relative(n), True) for n in ["project.godot", *args.include]]
    specs += [("project", relative(n), False) for n in args.index]
    for value in args.external:
        label, _, name = value.partition("=")
        require(name and LABEL.fullmatch(label) and label not in roots, "invalid external root")
        directory = check_dir(name)
        require(directory != Path.home() and directory.parent != directory, "select a dedicated external folder")
        require(not any(directory.is_relative_to(r) or r.is_relative_to(directory) for r in roots.values()),
                "overlapping source directories")
        roots[label] = directory
        specs.extend((label, relative(p.name), True) for p in sorted(roots[label].iterdir()))

    def inventory():
        items = {label: {} for label in roots}
        skip = {label: [] for label in roots}
        for label, rel, copied in specs:
            root = roots[label]
            location(root / rel)
            collect(root, rel, items[label], copied, skip[label])
        return items, skip

    items, skip = inventory()
    for paths in items.values():
        unique = {unicodedata.normalize("NFC", str(name)).casefold() for name in paths}
        require(len(unique) == len(paths), "filenames collide on case-insensitive filesystems")
    target = create_output(args.output, roots.values())
    records = []
    for label, paths in items.items():
        for rel, (identity, materialized) in sorted(paths.items()):
            dest = target / "files" / label / rel if materialized else None
            checksum = transfer(roots[label] / rel, identity, dest, args.clone,
                                rel.suffix.lower()[1:] in TEXT)
            records.append(dict(root=label, path=str(rel), sha256=checksum,
                                size=identity[2], materialized=materialized))
    require(inventory() == (items, skip), "source inventory changed during capture")
    manifest = dict(schema=1, files=records, skipped=skip)
    raw = (json.dumps(manifest, sort_keys=True, indent=2) + "\n").encode()
    (target / "manifest.sha256").write_text(hashlib.sha256(raw).hexdigest() + "\n")
    (target / "manifest.json").write_bytes(raw)
    return records


def checked_manifest(root):
    for name in ("manifest.json", "manifest.sha256"):
        require(stat.S_ISREG(classify(root / name).st_mode), "missing manifest")
    raw = (root / "manifest.json").read_bytes()
    require(hashlib.sha256(raw).hexdigest() == (root / "manifest.sha256").read_text().strip(),
            "manifest checksum mismatch")
    data = json.loads(raw)
    require(data["schema"] == 1 and isinstance(data["files"], list), "invalid schema")
    entries = set()
    for item in data["files"]:
        require(LABEL.fullmatch(item["root"]) and allowed(relative(item["path"])),
                "unsafe snapshot entry")
        require(type(item["materialized"]) is bool and type(item["size"]) is int
                and item["size"] >= 0 and re.fullmatch("[0-9a-f]{64}", item["sha256"]),
                "invalid snapshot entry")
        key = unicodedata.normalize("NFC", item["root"] + "/" + item["path"]).casefold()
        require(key not in entries, "duplicate snapshot entry")
        entries.add(key)
    require(any(i["root"] == "project" and i["path"] == "project.godot" and i["materialized"]
                for i in data["files"]), "missing project descriptor")
    return data["files"]


def check(args):
    root = check_dir(args.snapshot)
    records = checked_manifest(root)
    target = create_output(args.output, [root]) if args.command == "restore" else None
    for item in records:
        if not item["materialized"]:
            continue
        rel = Path(item["root"]) / item["path"]
        path = location(root / "files" / rel)
        info = classify(path)
        require(stat.S_ISREG(info.st_mode) and info.st_size == item["size"], "file size mismatch")
        transfer(path, signature(info), target / rel if target else None, args.clone, match=item["sha256"])
    return records


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="command", required=True)
    for action in ("capture", "verify", "restore"):
        cmd = commands.add_parser(action)
        if action == "capture":
            cmd.add_argument("--project", required=True)
            cmd.add_argument("--include", action="append", default=[], metavar="RELATIVE_PATH")
            cmd.add_argument("--index", action="append", default=[], metavar="RELATIVE_PATH")
            cmd.add_argument("--external", action="append", default=[], metavar="NAME=DIR")
        else:
            cmd.add_argument("snapshot")
        if action != "verify":
            cmd.add_argument("--output", required=True)
            cmd.add_argument("--clone", action="store_true")
        else:
            cmd.set_defaults(clone=False)
    args = cli.parse_args()
    os.umask(0o077)
    try:
        records = capture(args) if args.command == "capture" else check(args)
        materialized = [f for f in records if f["materialized"]]
        print(json.dumps(dict(operation=args.command, stored=len(materialized),
                              stored_bytes=sum(f["size"] for f in materialized),
                              inventory_only=len(records) - len(materialized))))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        cli.exit(1, f"{args.command} failed: {exc}\n")


if __name__ == "__main__":
    main()
