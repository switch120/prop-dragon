"""Generate a small original sound, transcode it and check the round trip."""
from array import array
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import time
import wave

start_time = time.monotonic()
rate = 48000
notes = [(0, 440), (0.23, 659.25), (0.44, 880), (0.82, 987.77), (1.04, 1318.51)]
samples = array('h')
for i in range(rate * 3):
    signal = 0.0
    for start, freq in notes:
        t = i / rate - start
        if t < 0:
            continue
        f = math.tau * freq * t
        signal += min(1.0, t * 95) * math.exp(-3.6 * t) * (math.sin(f) + .3 * math.sin(2.01 * f))
    samples.append(round(10600 * signal * min(1, (3 - i / rate) * 10)))
assert 1000 < max(map(abs, samples)) < 32767
if sys.byteorder != 'little':
    samples.byteswap()
with wave.open('/tmp/power.wav', 'wb') as wav:
    wav.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
    wav.writeframes(samples.tobytes())

def run(*args):
    return subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-nostdin', *args])

run('-y', '-i', '/tmp/power.wav', 'power.flac')
assert run('-i', 'power.flac', '-f', 's16le', '-') == samples.tobytes()
Path('power.wav').write_bytes(Path('/tmp/power.wav').read_bytes())
report = dict(verified=True, rate=rate, channels=1, duration=len(samples) / rate,
              sha256=hashlib.sha256(Path('power.wav').read_bytes()).hexdigest(),
              version=run('-version').decode().splitlines()[0].split()[2])
report['elapsed_seconds'] = round(time.monotonic() - start_time, 3)
peak = Path('/sys/fs/cgroup/memory.peak')
if peak.is_file():
    report['peak_bytes'] = int(peak.read_text())
Path('audio.json').write_text(json.dumps(report))
print(report)
