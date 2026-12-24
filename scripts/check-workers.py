#!/usr/bin/env python3
"""Check the built-in workshop media over HTTP using only the standard library."""

import hashlib
import io
import json
import math
import os
import statistics
import struct
import sys
import time
import wave
import zlib
from urllib.error import URLError
from urllib.request import ProxyHandler, build_opener


def check(condition, message):
    if not condition:
        raise ValueError(message)


def fetch(path=""):
    port = int(os.environ["PD_PORT"])
    url = f"http://127.0.0.1:{port}/api/projects/workshop"
    if path:
        url += "/" + path
    client = build_opener(ProxyHandler({}))
    client.addheaders = [('X-Desktop-Session', os.environ['PD_SESSION'])]
    with client.open(url, timeout=15) as response:
        data = response.read(8 * 1024 * 1024 + 1)
    check(0 < len(data) <= 8 * 1024 * 1024, f"Unexpected payload size for {path}")
    return data


def check_rig(data, report):
    magic, version, size, length, kind = struct.unpack_from("<4sIII4s", data)
    check((magic, version, size, kind) == (b"glTF", 2, len(data), b"JSON"), "Invalid GLB header")
    doc = json.loads(data[20:20 + length])
    size, kind = struct.unpack_from("<I4s", data, 20 + length)
    check(kind == b"BIN\0" and size > 0 and size + length + 28 == len(data), "Missing GLB binary chunk")
    joints = [doc["nodes"][i]["name"] for i in doc["skins"][0]["joints"]]
    check(joints == report["bones"] == ["Base", "Arm", "Socket.Tool"], "Missing joints")
    check(report["socket"] == "Socket.Tool" and 0 <= report["socket_drift"] < 0.001, "Socket drift")
    check(report["action"] == "Wave" and any(
        a["name"] == "Wave" and a["channels"] for a in doc["animations"]
    ), "Wave animation missing")
    check(any(image.get("name") == report["texture"] and "bufferView" in image
              for image in doc["images"]), "Missing embedded display texture")
    check(all({"JOINTS_0", "WEIGHTS_0", "TEXCOORD_0"} <= p["attributes"].keys()
              for p in doc["meshes"][0]["primitives"]), "Incomplete skin or missing UVs")
    print(f"Blender {report['version']} · {len(data)} bytes · {len(joints)} joints · Wave")


def check_sound(data, report):
    with wave.open(io.BytesIO(data), "rb") as wav:
        rate = wav.getframerate()
        check(rate == report["rate"] == 48000 and wav.getnchannels() == report["channels"] == 1
              and wav.getsampwidth() == 2, "Expected mono 48 kHz signed 16-bit PCM")
        check(wav.getnframes() == 3 * rate and report["duration"] == 3, "Expected 3-second sound")
        pcm = wav.readframes(wav.getnframes())
    samples = struct.unpack(f"<{3 * rate}h", pcm)
    peak = max(map(abs, samples))
    rms = math.sqrt(sum(x*x for x in samples) / len(samples))
    check(1000 < peak < 32767 and rms > 100 and min(samples) < -1000, "Silent or clipped sound")
    check(hashlib.sha256(data).hexdigest() == report["sha256"], "WAV differs from audio report")
    print(f"FFmpeg {report['version']} · 48 kHz mono · peak {peak} · RMS {rms:.1f}")


def paeth(left, above, corner):
    # The PNG Paeth filter chooses the closest neighbor to left + above - corner.
    a, b = abs(above - corner), abs(left - corner)
    c = abs(left + above - 2 * corner)
    if a <= b and a <= c:
        return left
    return above if b <= c else corner


def check_preview(data, label, width, height):
    """Decode the workers' non-interlaced, 8-bit RGB(A) PNGs, including row filters."""
    check(data.startswith(b"\x89PNG\r\n\x1a\n"), f"{label}: expected PNG")
    pos, channels = 8, 0
    compressed = bytearray()
    while pos < len(data):
        size, kind = struct.unpack_from(">I4s", data, pos)
        end = pos + 8 + size
        crc, = struct.unpack_from(">I", data, end)
        check(zlib.crc32(data[pos+4:end]) == crc, f"{label}: damaged PNG chunk")
        chunk = data[pos+8:end]
        pos = end + 4
        if kind == b"IHDR":
            w, h, bits, color, codec, filt, interlace = struct.unpack(">IIBBBBB", chunk)
            check((w, h, bits, codec, filt, interlace) == (width, height, 8, 0, 0, 0)
                  and color in (2, 6), f"{label}: unexpected PNG format or dimensions")
            channels = 3 if color == 2 else 4
        elif kind == b"IDAT":
            compressed.extend(chunk)
        elif kind == b"IEND":
            break
    check(channels and kind == b"IEND" and pos == len(data), f"{label}: invalid PNG structure")
    stride = width * channels
    length = height * (stride + 1)
    codec = zlib.decompressobj()
    raw = codec.decompress(compressed, length + 1)
    check(codec.eof and len(raw) == length, f"{label}: invalid pixel data")
    above = bytearray(stride)
    luminance = []
    for offset in range(0, length, stride + 1):
        mode = raw[offset]
        check(mode <= 4, f"{label}: invalid row filter")
        row = bytearray(raw[offset+1:offset+stride+1])
        if mode:
            for i in range(stride):
                left = row[i-channels] if i >= channels else 0
                up = above[i]
                if mode == 1:
                    value = left
                elif mode == 2:
                    value = up
                elif mode == 3:
                    value = (left + up) // 2
                else:
                    value = paeth(left, up, above[i-channels] if i >= channels else 0)
                row[i] = (row[i] + value) & 255
        # Sample visible pixels on a grid. Antialiasing varies between CPUs.
        if (offset // (stride + 1)) % 4 == 0:
            for i in range(0, stride, 4 * channels):
                if channels == 3 or row[i+3] >= 128:
                    luminance.append((row[i] + 2 * row[i+1] + row[i+2]) / 4)
        above = row
    check(len(luminance) >= width * height // 32, f"{label}: mostly transparent")
    deviation = statistics.pstdev(luminance)
    check(deviation > 12, f"{label}: unexpectedly flat preview")
    print(f"{label} · {width}×{height} · luminance stddev {deviation:.1f}")


def await_workshop():
    # Database readiness comes before slower renders and the catalog refresh.
    deadline = time.monotonic() + 240
    while True:
        project = json.loads(fetch())
        check(not project["failed"], "Workshop indexing failed")
        ids = {asset["id"] for asset in project["assets"]}
        report = json.loads(fetch("report"))
        missing = [key for key in ("blender", "godot") if not report.get(key)]
        missing.extend(sorted({"scene", "rig"} - ids))
        if not missing:
            return report
        check(time.monotonic() < deadline, "Timed out waiting for " + ", ".join(missing))
        time.sleep(2)


def main():
    report = await_workshop()
    blender, godot, audio = report["blender"], report["godot"], report["audio"]
    check(blender["verified"] is True and (not audio or audio["verified"] is True), "Worker verification missing")
    check((godot["width"], godot["height"]) == (1280, 720) and godot["frames"] >= 3
          and godot["renderer"] == "gl_compatibility", "Unexpected Godot renderer or frame count")
    print(f"Godot {godot['version']} · {godot['renderer']} · {godot['adapter']}")
    check_rig(fetch("assets/rig/file"), blender)
    if audio:
        check_sound(fetch("assets/power/file"), audio)
    source = fetch("assets/rig/source")
    check(source.startswith(b"BLENDER") and blender["native_verified"]
          and hashlib.sha256(source).hexdigest() == blender["native_sha256"], "Unexpected native source")
    for view in ("preview", "front", "side", "back"):
        check_preview(fetch("assets/rig/" + view), "Rig " + view, 400, 400)
    check_preview(fetch("assets/scene/file"), "Scene", 1280, 720)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, IndexError, TypeError, OSError, URLError,
            EOFError, struct.error, zlib.error, wave.Error) as exc:
        sys.exit(f"Workshop check failed: {exc}")
