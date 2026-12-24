"""Offline single-slot queue. Only fixed Blender commands and generated paths."""
import os
from pathlib import Path
import re
import signal
import subprocess
import time

ROOT = Path('/jobs')
os.umask(0o077)


def run_render(invocation, cancel):
    # Keep the independent timeout watchdog. Give this job its own process
    # group so cancellation reaches Blender even if it ignores SIGTERM.
    process = subprocess.Popen(invocation, start_new_session=True, stdin=subprocess.DEVNULL,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        while not cancel.exists():
            try:
                return process.wait(timeout=0.2)
            except subprocess.TimeoutExpired:
                continue
    finally:
        if process.returncode is None:
            try:
                os.killpg(process.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            process.wait(timeout=5)
        # As container PID 1 we also inherit any children orphaned when
        # timeout and Blender die together. Reap only this job's group.
        deadline = time.monotonic() + 5
        while True:
            try:
                pid, _ = os.waitpid(-process.pid, os.WNOHANG)
            except ChildProcessError:
                break
            if not pid:
                if time.monotonic() >= deadline:
                    raise RuntimeError('Renderer process group did not stop')
                time.sleep(0.02)


def render(marker):
    folder = marker.parent
    slot = folder.name
    if not re.fullmatch(r'[0-9a-f-]{36}/(original|take-[1-3])', folder.relative_to(ROOT).as_posix()):
        return
    if folder.resolve() != folder or not marker.is_file():
        return
    marker.unlink()
    cancel = folder / 'cancel'
    if cancel.exists() or (folder / 'metrics.json').exists():
        return
    invocation = ['timeout', '--kill-after=5s', '135s', '/opt/blender/blender', '-b',
                  '--factory-startup', '--disable-autoexec', '-noaudio', '-t', '2',
                  '--python-exit-code', '1', '--python', '/opt/copper.py', '--',
                  str(folder / 'model.glb'), str(folder)]
    if slot != 'original':
        invocation += ['--reference', str(folder.parent / 'original/metrics.json')]
    status = run_render(invocation, cancel)
    if status is None or cancel.exists():
        return
    if status or not (folder / 'metrics.json').is_file():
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
