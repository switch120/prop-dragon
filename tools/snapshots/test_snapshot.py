import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.base = Path(scratch.name).resolve()
        self.source = self.base / "game"
        self.review = self.source / ".asset-review"
        self.review.mkdir(parents=True)
        (self.source / "project.godot").write_text("config_version=5")
        (self.review / "review.json").write_text('{"decision":"keep"}')
        self.bundle = self.base / "bundle"
        self.destination = self.base / "restore"

    def cli(self, *args, error=False):
        result = subprocess.run([sys.executable, "-B", Path(__file__).with_name("snapshot.py"), *args],
                                capture_output=True, text=True, timeout=10)
        self.assertEqual(result.returncode, int(error), result.stderr)
        self.assertNotIn("Traceback", result.stderr)
        if not error:
            return json.loads(result.stdout)

    def capture(self, *other, error=False):
        return self.cli("capture", "--project", self.source, "--include", ".asset-review",
                        "--output", self.bundle, *other, error=error)

    def test_restores_selected_files_only_and_preserves_source(self):
        external = self.base / "selected"
        external.mkdir()
        (external / "clip.wav").write_bytes(b"candidate")
        (self.source / "art.glb").write_bytes(b"large")
        (self.source / "other.json").write_text("{}")
        result = self.capture("--external", f"library={external}", "--index", "art.glb")
        self.assertEqual((result["stored"], result["inventory_only"]), (3, 1))
        self.assertEqual(self.bundle.stat().st_mode & 0o777, 0o700)
        self.assertNotIn(str(self.base), (self.bundle / "manifest.json").read_text())
        self.cli("verify", self.bundle)
        self.cli("restore", self.bundle, "--output", self.destination)
        restored = self.destination / "project"
        self.assertFalse((restored / "other.json").exists())
        self.assertFalse((restored / "art.glb").exists())
        self.assertEqual((self.destination / "library/clip.wav").read_bytes(), b"candidate")
        path = restored / ".asset-review/review.json"
        self.assertEqual(path.read_text(), '{"decision":"keep"}')
        path.write_text("new")
        self.assertEqual((self.review / "review.json").read_text(), '{"decision":"keep"}')

    def test_excludes_config_secrets_and_saves(self):
        for name in (".env", "openai-env-path", "token.json", "save1.json", "save_game.json",
                     "export_presets.cfg", "secrets.json", "server.log", "payload.exe"):
            (self.review / name).write_text("sensitive")
        (self.review / "saves").mkdir()
        (self.review / "saves/slot.json").write_text("sensitive")
        (self.review / "key.wav").write_text("audio")
        self.assertEqual(self.capture()["stored"], 3)

    def test_embedded_credential_aborts(self):
        (self.review / "review.json").write_text('{"api_key":"test-value"}')
        self.capture(error=True)
        self.assertFalse((self.bundle / "manifest.json").exists())

    def test_refuses_nested_or_existing_output(self):
        self.cli("capture", "--project", self.source, "--output", self.source / "child", error=True)
        self.capture()
        self.capture(error=True)
        self.cli("restore", self.bundle, "--output", self.source, error=True)
        self.cli("restore", self.bundle, "--output", self.bundle / "child", error=True)

    def test_rejects_symlink_and_nonregular_source(self):
        link = self.review / "bad.json"
        link.symlink_to(self.source / "project.godot")
        self.capture(error=True)
        link.unlink()
        os.mkfifo(link)
        self.capture(error=True)

    def test_rejects_unsafe_paths_and_overlaps(self):
        for invalid in ("../other", "/etc", "nested/../other", "A:/tmp", ".", ".asset-review"):
            self.capture("--include", invalid, error=True)
        self.capture("--external", f"../escape={self.review}", error=True)
        self.capture("--external", f"overlap={self.review}", error=True)

    def test_corrupt_or_missing_payload_fails_verification(self):
        self.capture()
        payload = self.bundle / "files/project/project.godot"
        payload.write_text("config_version=4")
        self.cli("verify", self.bundle, error=True)
        payload.unlink()
        self.cli("verify", self.bundle, error=True)
        payload.symlink_to(self.source / "project.godot")
        self.cli("restore", self.bundle, "--output", self.destination, error=True)

    def test_output_must_be_outside_repositories_and_games(self):
        repo = self.base / "public"
        (repo / ".git").mkdir(parents=True)
        self.cli("capture", "--project", self.source, "--output", repo / "bundle", error=True)
        self.capture()
        self.cli("restore", self.bundle, "--output", self.source / "import", error=True)
        self.assertFalse((self.source / "import").exists())

    def test_restoration_rejects_ambiguous_names(self):
        self.capture()
        manifest = self.bundle / "manifest.json"
        data = json.loads(manifest.read_bytes())
        first = data["files"][0]
        data["files"].append(dict(first, path=first["path"].upper()))
        manifest.write_text(json.dumps(data))
        (self.bundle / "manifest.sha256").write_text(hashlib.sha256(manifest.read_bytes()).hexdigest())
        self.cli("restore", self.bundle, "--output", self.destination, error=True)
        self.assertFalse(self.destination.exists())

    def test_manifest_tampering_and_traversal(self):
        self.capture()
        manifest = self.bundle / "manifest.json"
        data = json.loads(manifest.read_bytes())
        data["files"][0]["path"] = "../../outside.json"
        manifest.write_text(json.dumps(data))
        self.cli("verify", self.bundle, error=True)
        (self.bundle / "manifest.sha256").write_text(hashlib.sha256(manifest.read_bytes()).hexdigest())
        self.cli("restore", self.bundle, "--output", self.destination, error=True)
        self.assertFalse(self.destination.exists())
        self.assertFalse((self.base / "outside.json").exists())


if __name__ == "__main__":
    unittest.main()
