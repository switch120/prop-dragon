"""Verify or provision the exact 40 consented pilot GLBs. Never scan the game or sync a bucket."""
import argparse
import base64
import hashlib
import json
import os
import struct
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GROUPS = {"Birds": "birds/meshy", "Bugs and spiders": "bugs", "Fish": "fishing",
          "Land animals": "critters/terrestrial", "Freshwater": "critters/freshwater", "Crabs": "critters/crabs"}
PREFIX = "pilot/wildlife/v1/"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify(source, item):
    name = item["original"]
    require(name == Path(name).name and name.endswith(".glb"), "Unexpected source name")
    path = source / GROUPS[item["group"]] / name
    require(path.resolve().is_relative_to(source.resolve()), "Source outside model root")
    data = path.read_bytes()
    require(0 < len(data) == item["bytes"] <= 4_000_000 and hashlib.sha256(data).hexdigest() == item["version"], name)
    magic, version, size, n, chunk = struct.unpack_from("<4s4I", data)
    require((magic, version, size, chunk) == (b"glTF", 2, len(data), 0x4E4F534A), name)
    doc = json.loads(data[20:20+n])
    require(all("uri" not in entry for key in ("buffers", "images") for entry in doc.get(key, [])), name)
    require([a["name"] for a in doc["animations"]] == item["clips"], name)
    require(len(doc["skins"]) == item["skins"] and
            len({joint for skin in doc["skins"] for joint in skin["joints"]}) == item["joints"], name)
    return data


def aws(*args):
    return json.loads(subprocess.check_output(["aws", "--region", "us-east-1", "--output", "json", *args]))


def provision(source, assets, reader=verify):
    require(aws("sts", "get-caller-identity")["Account"] == os.environ["EXPECTED_ACCOUNT"], "Wrong account")
    bucket = aws("cloudformation", "describe-stack-resource", "--stack-name", "prop-dragon-community",
                 "--logical-resource-id", "Objects")["StackResourceDetail"]["PhysicalResourceId"]
    require(bucket.startswith("prop-dragon-community-objects-"), "Unexpected bucket")
    controls = aws("s3api", "get-public-access-block", "--bucket", bucket)["PublicAccessBlockConfiguration"]
    require(len(controls) == 4 and all(controls.values()), "Block public access before upload")
    require(aws("s3api", "get-bucket-versioning", "--bucket", bucket)["Status"] == "Enabled", "Enable versioning")
    existing = {obj["Key"] for obj in aws("s3api", "list-objects-v2", "--bucket", bucket,
                                          "--prefix", PREFIX).get("Contents", [])}

    def upload(item):
        key = PREFIX + item["version"] + (".bin" if item.get("part") else ".glb")
        checksum = base64.b64encode(bytes.fromhex(item["version"])).decode()
        if key not in existing:
            with tempfile.NamedTemporaryFile() as temp:
                temp.write(reader(source, item))
                temp.flush()
                aws("s3api", "put-object", "--bucket", bucket, "--key", key, "--if-none-match", "*",
                    "--body", temp.name, "--checksum-sha256", checksum, "--content-type",
                    "application/octet-stream" if item.get("part") else "model/gltf-binary",
                    "--cache-control", "private,no-store")
        remote = aws("s3api", "head-object", "--bucket", bucket, "--key", key, "--checksum-mode", "ENABLED")
        require(remote["ChecksumSHA256"] == checksum and remote["ContentLength"] == item["bytes"], key)
        print("Verified", item["id"], flush=True)

    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(upload, assets))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_root", type=Path)
    parser.add_argument("--upload-pilot", action="store_true")
    args = parser.parse_args()
    collection = json.loads((ROOT / "shared/wildlife.json").read_text())
    require(len(collection) == len(set(item["id"] for item in collection)) == 40, "Unexpected manifest")
    for row in collection:
        verify(args.model_root, row)
    print("Verified", len(collection), "originals and", sum(len(row["clips"]) for row in collection), "clips")
    if args.upload_pilot:
        provision(args.model_root, collection)
