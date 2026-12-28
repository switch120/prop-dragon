"""Manual releases only. Never print service responses or upload AWS state to CI."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from access import FUNCTIONS, KEYS
from backend import changes, parse, require, settings, update_request, validate

ORIGIN = "https://propdragon.app"
BUILD = Path("dist/hosted")
CACHE = "max-age=0,s-maxage=60,must-revalidate"
STABLE = ("CREATE_COMPLETE", "UPDATE_COMPLETE", "UPDATE_ROLLBACK_COMPLETE")


def aws(service, operation, *args):
    result = subprocess.run(["aws", service, operation, *args, "--output", "json",
                             "--region", "us-east-1", "--no-cli-pager"], capture_output=True)
    if result.returncode:
        code = re.search(rb"An error occurred \((\w+)\)", result.stderr)
        reason = code[1].decode() if code else "failed"
        raise RuntimeError(f"{service} {operation} {reason}")
    return json.loads(result.stdout or b"{}")


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(data):
    return json.dumps(data, sort_keys=True, separators=(",", ":")).encode()


def stack(name):
    value = aws("cloudformation", "describe-stacks", "--stack-name", "prop-dragon-" + name)["Stacks"][0]
    require(value["StackStatus"] in STABLE, name + " is not stable")
    settings(value)
    return value


def outputs(value):
    return {entry["OutputKey"]: entry["OutputValue"] for entry in value["Outputs"]}


def template(value):
    return aws("cloudformation", "get-template", "--stack-name", value["StackId"],
               "--template-stage", "Original")["TemplateBody"]


def pilot(html):
    match = re.search(rb'id="pd-workshop">(.+?)</script>', html)
    require(match and b"Content-Security-Policy" in html, "Invalid Studio HTML")
    workshop = json.loads(match[1])
    require(not workshop["download"] and workshop["model"] and workshop["thumb"],
            "Unexpected download or missing Workshop sample")
    return workshop["pilot"]


def web_files():
    payload = {}
    for key in KEYS:
        file = "index.html" if key.startswith("studio") else key
        data = (BUILD / "pilot" / file).read_bytes()
        require(data and not re.search(rb"-----BEGIN [A-Z ]*PRIVATE KEY-----|AKIA[A-Z0-9]{16}|"
                                       rb"/Users/|sourceMappingURL=|client_secret\s*[:=]", data),
                "Unexpected content in " + file)
        payload[key] = data
    metadata = json.loads(payload["meshy-client.json"])
    require(metadata["client_id"] == ORIGIN + "/meshy-client.json" and
            metadata["client_uri"] == ORIGIN + "/studio" and
            metadata["redirect_uris"] == [ORIGIN + "/meshy.html"],
            "Unexpected Meshy client or redirect")
    return payload


def current(bucket, key):
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "data"
        meta = aws("s3api", "get-object", "--bucket", bucket, "--key", key, str(path))
        body = path.read_bytes()
    return meta, body


def unpack(obj):
    meta, body = obj
    return gzip.decompress(body) if meta.get("ContentEncoding") == "gzip" else body


def put(bucket, key, body, *options):
    with tempfile.NamedTemporaryFile() as file:
        file.write(body)
        file.flush()
        aws("s3api", "put-object", "--bucket", bucket, "--key", key, "--body", file.name, *options)


def backup(key, body):
    bucket = os.environ["HOSTED_MODELS"].strip()
    prefix = f'deployment/hosted/{os.environ["GITHUB_RUN_ID"]}-{os.environ["GITHUB_RUN_ATTEMPT"]}'
    path = prefix + "/" + key
    put(bucket, path, body, "--if-none-match", "*", "--server-side-encryption", "AES256")
    require(current(bucket, path)[1] == body, "Private backup mismatch")
    return f"https://{bucket}.s3.us-east-1.amazonaws.com/{path}"


def check_public(config, members, bucket, files):
    check_pages(ORIGIN, files)
    check_access(config, members, bucket)


def check_pages(origin, files):
    for path, body in files.items():
        result = subprocess.run(["curl", "-fsS", "--compressed", "--max-time", "30",
                                 origin + "/" + path], capture_output=True)
        require(result.returncode == 0 and result.stdout == body, "Public bytes differ for " + path)


def check_access(config, members, bucket):
    for url, method, status in (
            (config["api"] + "/sync", "POST", "401"),
            (config["starter"] + "/starter", "POST", "401"),
            (members["ApiUrl"].rstrip("/") + "/me", "GET", "401"),
            (config["starter"] + "/stripe-test", "POST", "404"),
            (f"https://{bucket}.s3.us-east-1.amazonaws.com/index.html", "GET", "403")):
        result = subprocess.run(["curl", "-sS", "-X", method, "--max-time", "20", "-o", "/dev/null",
                                 "-w", "%{http_code}", url], capture_output=True)
        require(result.stdout.decode() == status, "Unexpected public access or billing response")


def publish_web(site, before, files, changed):
    for key in changed:
        meta, raw = before[key]
        # Use a unique backup name for the literal trailing-slash key.
        file = "web/" + key.replace("/", "-slash")
        backup(file, raw)
        backup(file + ".metadata", encode(meta))
    for key in changed:
        data = files[key]
        options = ["--if-match", before[key][0]["ETag"], "--cache-control", CACHE, "--content-type"]
        if key.endswith(".json"):
            options += ["application/json"]
        else:
            data = gzip.compress(data, mtime=0)
            options += ["text/html; charset=utf-8", "--content-encoding", "gzip"]
        put(site["Site"], key, data, *options)
        require(unpack(current(site["Site"], key)) == files[key], "Uploaded bytes differ")
        print("Uploaded", key, digest(files[key]), flush=True)
    args = ["--distribution-id", site["Distribution"]]
    invalidation = aws("cloudfront", "create-invalidation", *args, "--paths",
                       "/studio*", "/drive.html", "/meshy*")
    aws("cloudfront", "wait", "invalidation-completed", *args, "--id", invalidation["Invalidation"]["Id"])


def publish_stack(name, old, previous, candidate, changed):
    print("Preparing", name, flush=True)
    backup(name + ".stack", encode(old))
    backup(name + ".template", previous.encode() if name == "members" else encode(previous))
    label = f'Hosted-{os.environ["GITHUB_RUN_ID"]}-{os.environ["GITHUB_RUN_ATTEMPT"]}-{name}'
    request = update_request(old, label)
    raw = candidate if name == "members" else encode(candidate).decode()
    if len(raw.encode()) > 51200:
        request["TemplateURL"] = backup(name + ".candidate", raw.encode())
    else:
        request["TemplateBody"] = raw
    require(stack(name) == old, name + " changed during release")
    with tempfile.NamedTemporaryFile() as file:
        file.write(encode(request))
        file.flush()
        identifier = aws("cloudformation", "create-change-set", "--cli-input-json", "file://" + file.name)["Id"]
    args = ["--stack-name", old["StackId"], "--change-set-name", identifier]
    try:
        aws("cloudformation", "wait", "change-set-create-complete", *args)
        validate(name, changed, aws("cloudformation", "describe-change-set", *args))
        require(stack(name) == old, name + " changed during review")
    except Exception:
        aws("cloudformation", "delete-change-set", *args)
        raise
    aws("cloudformation", "execute-change-set", *args)
    aws("cloudformation", "wait", "stack-update-complete", "--stack-name", old["StackId"])
    live = stack(name)
    require(settings(old) == settings(live) and not changes(name, template(live), candidate),
            name + " failed post-deploy verification")
    print("Verified", name, digest(raw.encode()), flush=True)


def run(target, publish):
    web = target in ("web", "both")
    backend = target in ("backend", "both")
    states = {name: stack(name) for name in FUNCTIONS}
    site = outputs(states["pilot"])
    api = outputs(states["starter"])
    members = outputs(states["members"])
    before = {key: current(site["Site"], key) for key in KEYS}
    live = {key: unpack(obj) for key, obj in before.items()}
    files = web_files() if web else live
    config = pilot(files["studio"])
    require(config == pilot(live["studio"]) and config["origin"] == ORIGIN and
            config["client"] == site["WebClient"] and config["api"] == site["ApiUrl"] and
            config["starter"] == api["Endpoint"] and config["eventHost"] == api["EventHost"],
            "Studio endpoints changed. Review configuration separately.")
    check_public(config, members, site["Site"], live)
    changed = [key for key in KEYS if live[key] != files[key]]
    print("Studio changes", changed, "SHA256", digest(files["studio"]), flush=True)
    updates = {}
    plan = [target, states, [(key, before[key][0]["ETag"], digest(files[key])) for key in KEYS]]
    if backend:
        for name, state in states.items():
            previous = template(state)
            candidate = parse(name, (BUILD / "templates" / name).read_text())
            delta = changes(name, previous, candidate)
            plan.append([name, previous, candidate])
            print(name, "changes", delta, flush=True)
            if delta:
                updates[name] = (state, previous, candidate, delta)
    fingerprint = digest(encode(plan))
    if not publish:
        if "GITHUB_OUTPUT" in os.environ:
            with open(os.environ["GITHUB_OUTPUT"], "a") as output:
                print("fingerprint=" + fingerprint, file=output)
                print("changed=" + str(bool(updates or changed)).lower(), file=output)
        print("Read-only checks passed")
        return
    require(fingerprint == os.environ["APPROVED_PLAN"], "Plan changed. Start a fresh run.")
    for name, update in updates.items():
        publish_stack(name, *update)
    if changed:
        publish_web(site, before, files, changed)
    check_public(config, members, site["Site"], files)
    print("Hosted release verified", os.environ["GITHUB_SHA"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("target", choices=["web", "backend", "both"])
    parser.add_argument("--publish", action="store_true")
    opts = parser.parse_args()
    try:
        run(opts.target, opts.publish)
    except RuntimeError as error:
        sys.exit(str(error))
    except Exception as error:
        sys.exit("Release stopped at line %d (%s)" %
                 (error.__traceback__.tb_next.tb_lineno, type(error).__name__))
