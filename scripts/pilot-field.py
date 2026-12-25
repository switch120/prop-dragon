"""Check only the approved pilot inventory. No project scanning, derivatives or private review pairs."""
import argparse
import hashlib
import json
import runpy
import struct
from pathlib import Path

pilot = runpy.run_path(str(Path(__file__).with_name("pilot-wildlife.py")))
require = pilot["require"]


def inventory(roots):
    rows = json.loads((pilot["ROOT"] / "shared/field.json").read_text())
    require(len(rows) == len({r["id"] for r in rows}) == 103, "Unexpected inventory")
    chunks = []
    for r in rows:
        root = roots[r["game"]].resolve()
        path = (root / r["file"]).resolve()
        require(path.is_relative_to(root) and path.name == r["original"], "Unexpected location")
        data = path.read_bytes()
        require(len(data) == r["bytes"] and hashlib.sha256(data).hexdigest() == r["version"], path.name)
        if r["kind"] == "model":
            magic, version, size, n, chunk = struct.unpack_from("<4s4I", data)
            require((magic, version, size, chunk) == (b"glTF", 2, len(data), 0x4E4F534A), path.name)
            doc = json.loads(data[20:20+n])
            require(all("uri" not in entry for key in ("buffers", "images") for entry in doc.get(key, [])), path.name)
            require([a["name"] for a in doc.get("animations", [])] == r["clips"], path.name)
            require(len({j for s in doc.get("skins", []) for j in s["joints"]}) == r["joints"], path.name)
            require(len(data) <= 4000000 and not r["parts"], path.name)
            chunks.append(dict(r, data=data))
        else:
            require((r["kind"] == "sound" and data[:4] == b"RIFF" and data[8:12] == b"WAVE") or
                    (r["kind"] == "texture" and data[:8] == b"\x89PNG\r\n\x1a\n"), path.name)
            offset = 0
            for part in r["parts"]:
                payload = data[offset:offset+part["bytes"]]
                require(0 < len(payload) == part["bytes"] <= 3800000 and
                        hashlib.sha256(payload).hexdigest() == part["version"], path.name)
                chunks.append(dict(part, id=r["id"], part=True, data=payload))
                offset += len(payload)
            require(offset == len(data), path.name)
    return chunks


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("grove", type=Path)
    parser.add_argument("zed", type=Path)
    parser.add_argument("--upload-pilot", action="store_true")
    args = parser.parse_args()
    parts = inventory({"Gumleaf Grove": args.grove, "Broadcast Zed": args.zed})
    print("Verified 103 files in", len(parts), "objects")
    if args.upload_pilot:
        pilot["provision"](None, parts, lambda _, item: item["data"])
