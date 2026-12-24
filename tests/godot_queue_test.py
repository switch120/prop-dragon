"""Exercise the real queue in an isolated Debian container with a stand-in benchmark."""
import os
from pathlib import Path
import shutil
import subprocess
import time
import unittest

QUEUE = Path('/opt/preview/queue.sh')
JOBS = Path('/jobs')


def until(condition):
    end = time.monotonic() + 5
    while not condition():
        if time.monotonic() >= end:
            raise AssertionError('Timed out waiting for benchmark worker')
        time.sleep(.05)


@unittest.skipUnless(QUEUE.is_file() and JOBS.is_dir() and not QUEUE.with_name('measure.sh').exists(), 'Run with ./gam test')
class BenchmarkQueue(unittest.TestCase):
    def test_cancellation_stops_descendants_before_next_job(self):
        # Force a descendant to survive TERM. Test cleanup even if measure.sh
        # exits before that descendant does.
        with QUEUE.with_name('measure.sh').open('x') as fixture:
            fixture.write("""
if [ "$2" = 1 ]; then
    mktemp -d > /tmp/stage
    sh -c 'trap "" TERM; echo $$ >/tmp/child; exec sleep 60' &
    wait
elif [ "$2" = 2 ]; then
    if kill -0 "$(cat /tmp/child)" 2>/dev/null; then exit 1; fi
    echo ok >/tmp/result.json
else
    exit 1
fi
""")
        worker = subprocess.Popen(['sh', str(QUEUE)])
        try:
            def submit(n):
                path = JOBS / ('lod-' + str(n) * 36)
                path.mkdir()
                (path / 'bias').write_text(str(n))
                (path / 'bias').rename(path / 'ready')
                return path

            first = submit(1)
            pid = Path('/tmp/child')
            until(lambda: pid.exists() and pid.read_text().strip())
            child = int(pid.read_text())
            os.kill(child, 0)
            second = submit(2)
            shutil.rmtree(first)
            until(lambda: (second / 'result.json').exists() or (second / 'failed').exists())
            self.assertEqual((second / 'result.json').read_text().strip(), 'ok')
            self.assertFalse(first.exists())
            with self.assertRaises(ProcessLookupError):
                os.kill(child, 0)
            self.assertFalse(Path(Path('/tmp/stage').read_text().strip()).exists())
            third = submit(3)
            until(lambda: (third / 'failed').exists())
            self.assertFalse((third / 'result.json').exists())
            self.assertIsNone(worker.poll())
        finally:
            worker.terminate()
            worker.wait(timeout=3)


if __name__ == '__main__':
    unittest.main()
