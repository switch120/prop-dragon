"""Offline single-slot queue. Only fixed Blender commands and generated paths."""
import os
from pathlib import Path
import re
import subprocess
import time

ROOT = Path('/jobs')
os.umask(0o077)


def render(marker):
    folder = marker.parent
    slot = folder.name
    if not re.fullmatch(r'[0-9a-f-]{36}/(original|take-[1-3])', folder.relative_to(ROOT).as_posix()):
        return
    if folder.resolve() != folder or not marker.is_file():
        return
    marker.unlink()
    if (folder / "cancel").exists() or (folder / 'metrics.json').exists():
        return
    invocation = ['timeout', '--kill-after=5s', '135s', '/opt/blender/blender', '-b',
                  '--factory-startup', '--disable-autoexec', '-noaudio', '-t', '2',
                  '--python-exit-code', '1', '--python', '/opt/copper.py', '--',
                  str(folder / 'model.glb'), str(folder)]
    if slot != 'original':
        invocation += ['--reference', str(folder.parent / 'original/metrics.json')]
    result = subprocess.run(invocation, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL)
    if result.returncode or not (folder / 'metrics.json').is_file():
        if not (folder / 'failure').exists():
            (folder / 'failure').write_text('render')


if __name__ == '__main__':
    Path('/tmp/render-ready').touch()
    while True:
        for path in ROOT.glob('*/*/pending'):
            try:
                render(path)
            except OSError:
                print('An offline render could not finish.', flush=True)
        time.sleep(0.6)
