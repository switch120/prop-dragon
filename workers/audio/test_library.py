"""Offline fixture checks using the worker's Python standard library."""

from array import array
from hashlib import sha256
import json
from math import log10, sqrt
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
import wave

import library


class LibraryTests(unittest.TestCase):
    def test_catalog_and_audio(self):
        with TemporaryDirectory() as root:
            folder = Path(root) / "library"
            library.build(folder)
            catalog = json.loads((folder / "catalog.json").read_bytes())
            self.assertGreaterEqual(len(catalog), 30)
            self.assertEqual(len({entry["sha256"] for entry in catalog}), len(catalog))
            self.assertEqual(len({entry["id"] for entry in catalog}), len(catalog))
            self.assertEqual({entry["category"] for entry in catalog}, {
                "Footsteps", "Foley", "Impacts", "Interface", "Sci-fi", "Ambience",
            })

            for entry in catalog:
                with self.subTest(clip=entry["id"]):
                    self.assertRegex(entry["id"], r"^[a-z0-9]+(-[a-z0-9]+)*$")
                    path = folder / (entry["id"] + ".wav")
                    self.assertEqual(sha256(path.read_bytes()).hexdigest(), entry["sha256"])
                    with wave.open(str(path), "rb") as wav:
                        self.assertEqual((wav.getnchannels(), wav.getsampwidth(), wav.getframerate()),
                                         (1, 2, 48_000))
                        samples = array("h", wav.readframes(wav.getnframes()))
                    if sys.byteorder != "little":
                        samples.byteswap()
                    self.assertEqual(len(samples) / 48_000, entry["duration"])
                    peak = max(map(abs, samples))
                    rms = sqrt(sum(x * x for x in samples) / len(samples))
                    self.assertEqual(round(20 * log10(peak / 32768), 2), entry["peakDb"])
                    self.assertEqual(round(20 * log10(rms / 32768), 2), entry["rmsDb"])
                    self.assertGreater(entry["rmsDb"], -33)
                    self.assertLessEqual(entry["peakDb"], -3)
                    waveform = entry["waveform"]
                    self.assertEqual(len(waveform), 48)
                    self.assertEqual(max(waveform), 1.0)
                    for i, value in enumerate(waveform):
                        self.assertTrue(0 <= value <= 1)
                        section = samples[i * len(samples) // 48:(i + 1) * len(samples) // 48]
                        self.assertEqual(value, round(max(abs(x) for x in section) / peak, 4))
                    if "loop" in entry["tags"]:
                        # Compare the seam with transitions inside this same texture.
                        delta = sum((a - b) ** 2 for a, b in zip(samples, samples[1:]))
                        self.assertLess(abs(samples[-1] - samples[0]), 5 * sqrt(delta / len(samples)))
                    else:
                        self.assertEqual((samples[0], samples[-1]), (0, 0))

    def test_render_is_repeatable_regardless_of_order(self):
        by_id = {clip[0]: clip for clip in library.CLIPS}
        clip = by_id["footstep-gravel"]
        before = library.synthesize(clip)
        library.synthesize(by_id["door-creak"])
        self.assertEqual(before, library.synthesize(clip))


if __name__ == "__main__":
    unittest.main()
