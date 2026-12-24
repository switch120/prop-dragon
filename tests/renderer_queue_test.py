"""Use the real timeout wrapper and a small Python process in place of Blender."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import renderer_queue as queue


class RendererQueue(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        self.folder = root / ('a' * 36) / 'original'
        self.folder.mkdir(parents=True)
        self.marker = self.folder / 'pending'
        self.marker.touch()
        self.enterContext(patch.object(queue, 'ROOT', root))

    def render(self, script, limit='10s'):
        popen = subprocess.Popen

        def start(args, **kwargs):
            self.assertEqual(args[:4], ['timeout', '--kill-after=5s', '135s', '/opt/blender/blender'])
            return popen([*args[:2], limit, sys.executable, '-c', script], cwd=self.folder, **kwargs)

        with patch.object(subprocess, 'Popen', start):
            queue.render(self.marker)
        self.assertFalse(self.marker.exists())

    def test_cancel_while_running_releases_slot_and_reaps_child(self):
        start = time.monotonic()
        self.render("""
import os, signal, time
from pathlib import Path
signal.signal(signal.SIGTERM, signal.SIG_IGN)
Path('pid').write_text(str(os.getpid()))
Path('cancel').touch()
time.sleep(6)
Path('metrics.json').touch()
""")
        self.assertLess(time.monotonic() - start, 4)
        self.assertFalse((self.folder / 'failure').exists())
        self.assertFalse((self.folder / 'metrics.json').exists())
        with self.assertRaises(ProcessLookupError):
            os.kill(int((self.folder / 'pid').read_text()), 0)

    def test_timeout_still_fails(self):
        self.render('import time; time.sleep(6)', '0.3s')
        self.assertEqual((self.folder / 'failure').read_text(), 'render')

    def test_completed_render(self):
        self.render("from pathlib import Path; Path('metrics.json').touch()")
        self.assertFalse((self.folder / 'failure').exists())


if __name__ == '__main__':
    unittest.main()
