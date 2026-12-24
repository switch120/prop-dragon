"""Exercise native export boundaries without opening Blender or touching any game."""
from hashlib import sha256
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import render


def glb(**fields):
    doc = {"asset": {"version": "2.0"}, "meshes": [{}], "buffers": [{"byteLength": 4}], **fields}
    text = json.dumps(doc).encode()
    text += b" " * (-len(text) % 4)
    return (struct.pack("<4sIII4s", b"glTF", 2, 32 + len(text), len(text), b"JSON")
            + text + struct.pack("<I4sI", 4, b"BIN\0", 0))


class RenderTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name).resolve()
        self.source = self.folder / "Model #1.glb"
        self.source.write_bytes(glb())

    @patch("render.subprocess.run")
    def test_rejects_non_embedded_and_malformed_inputs_before_launch(self, run):
        for data in (b"incomplete", glb()[:-1], glb() + b"x", glb(buffers=[{"uri": "model.bin"}]),
                     glb(images=[{"uri": "file:///etc/hosts"}]), glb(extras={"uri": "https://example.org"}),
                     glb(images=[{"uri": "data:image/png;base64,a"}]), glb(buffers=[{"byteLength": 7}])):
            with self.subTest(data=data):
                self.source.write_bytes(data)
                with self.assertRaises(ValueError):
                    render.render(self.source, self.folder)
        link = self.folder / "alias.glb"
        link.symlink_to(self.source)
        with self.assertRaises(OSError):
            render.render(link, self.folder)
        run.assert_not_called()

    @patch("render.subprocess.run")
    def test_cannot_publish_in_a_game(self, run):
        (self.folder / "project.godot").touch()
        exports = self.folder / "exports"
        exports.mkdir()
        with self.assertRaises(ValueError):
            render.render(self.source, exports)
        run.assert_not_called()
        self.assertEqual(list(exports.iterdir()), [])

    @patch("render.subprocess.run")
    def test_private_job_and_unique_destinations(self, run):
        def worker(command, **kwargs):
            job = kwargs["cwd"]
            self.assertEqual(kwargs["env"]["HOME"], str(job))
            self.assertNotIn("OPENAI_API_KEY", kwargs["env"])
            self.assertEqual(command[0], "/usr/bin/sandbox-exec")
            self.assertIn("(deny network*)", command[command.index("-p") + 1])
            for arg in ("--disable-autoexec", "--factory-startup", "--offline-mode", "--background"):
                self.assertIn(arg, command)
            self.assertNotIn(str(self.source), command)
            model, output = map(Path, command[-2:])
            self.assertEqual(model.read_bytes(), glb())
            output.mkdir()
            (output / "model.blend").write_bytes(b"BLENDER")
            for angle in ("front", "side"):
                (output / f"{angle}.png").write_bytes(b"\x89PNG\r\n\x1a\n")
            (output / "metrics.json").write_text(json.dumps({
                "sourceSha256": sha256(glb()).hexdigest(), "triangles": 20,
                "visible": True, "nativeBytes": 7, "renderer": "Cycles CPU",
            }))

        run.side_effect = worker
        with patch.dict("os.environ", {"OPENAI_API_KEY": "test"}):
            first = render.render(self.source, self.folder)
            second = render.render(self.source, self.folder)
        self.assertNotEqual(first["folder"], second["folder"])
        self.assertEqual(first["triangles"], 20)
        self.assertEqual(self.source.read_bytes(), glb())
        folder = Path(first["folder"])
        self.assertEqual(folder.parent, self.folder)
        self.assertEqual({p.name for p in folder.iterdir()}, set(render.OUTPUTS))
        self.assertFalse(run.call_args.kwargs["cwd"].exists())

    @patch("render.subprocess.run")
    def test_worker_failures_leave_no_export(self, run):
        with self.assertRaises(ValueError):
            render.render(self.source, self.folder)
        run.side_effect = subprocess.TimeoutExpired("blender", 180)
        with self.assertRaises(subprocess.TimeoutExpired):
            render.render(self.source, self.folder)
        self.assertEqual(list(self.folder.iterdir()), [self.source])


if __name__ == "__main__":
    unittest.main()
