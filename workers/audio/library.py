"""Render the offline sound library from oscillators and seeded noise."""

from array import array
from hashlib import sha256
from io import BytesIO
import json
from math import cos, exp, log10, pi, sin, sqrt, tau
from pathlib import Path
from random import Random
import sys
from tempfile import TemporaryDirectory
import wave

RATE = 48_000
OVERLAP = RATE // 4

# Each clip has its own seed. Reordering the catalog cannot change the audio.
CLIPS = [
    ("footstep-wood", "Boot on floorboards", "Footsteps", "walk wood plank hollow warm", 0.47),
    ("footstep-stone", "Heel on flagstone", "Footsteps", "walk stone rock hard indoor", 0.38),
    ("footstep-gravel", "Loose gravel", "Footsteps", "walk dirt gravel grit crunch", 0.52),
    ("footstep-grass", "Through tall grass", "Footsteps", "walk grass leaves soft brush", 0.49),
    ("footstep-metal", "Steel stair", "Footsteps", "walk metal grate ringing industrial", 0.74),
    ("footstep-water", "Shallow puddle", "Footsteps", "walk water wet mud splash", 0.66),
    ("door-creak", "Old hinge", "Foley", "door wood creak rusty squeak opening", 1.39),
    ("door-latch", "Latch clicks shut", "Foley", "door latch lock closing mechanical", 0.46),
    ("keyring", "Pocket keys", "Foley", "keys metal jingle inventory pickup", 0.90),
    ("page-turn", "Turning a page", "Foley", "paper book journal page flip", 0.64),
    ("fabric-rustle", "Canvas pack", "Foley", "cloth fabric bag gear rustle", 0.82),
    ("metal-clang", "Hammer on steel", "Impacts", "metal hammer strike bell ringing", 1.64),
    ("stone-debris", "Falling rubble", "Impacts", "stone rock debris concrete tumble", 1.28),
    ("wood-break", "Splintering board", "Impacts", "wood crate snap break debris", 0.86),
    ("glass-shatter", "Shattered glass", "Impacts", "glass window crystal break shards", 1.57),
    ("heavy-impact", "Heavy landing", "Impacts", "thud slam fall bass hit", 0.79),
    ("ui-hover", "Soft hover", "Interface", "ui hover navigation menu tick", 0.14),
    ("ui-confirm", "Confirm", "Interface", "ui accept confirm positive select", 0.39),
    ("ui-cancel", "Step back", "Interface", "ui cancel back menu dismiss", 0.32),
    ("ui-error", "Access denied", "Interface", "ui warning error alert negative", 0.53),
    ("coin", "Coin pickup", "Interface", "ui coin gold pickup reward", 0.76),
    ("quest-complete", "Quest complete", "Interface", "ui success reward achievement fanfare", 1.46),
    ("laser-zap", "Pulse blaster", "Sci-fi", "laser shot zap bright energy", 0.57),
    ("shield", "Shield deploying", "Sci-fi", "shield barrier charge electric power", 1.38),
    ("scanner", "Scanner ping", "Sci-fi", "radar scanner sonar ping echo", 1.48),
    ("warp", "Warp pass", "Sci-fi", "engine whoosh warp flyby transition", 1.56),
    ("creek", "Woodland creek", "Ambience", "loop stream creek water trickle river", 6.0),
    ("rain", "Rain on the roof", "Ambience", "loop rain storm weather drops", 6.0),
    ("wind", "Wind through pines", "Ambience", "loop wind forest breeze gust", 7.0),
    ("campfire", "Embers at night", "Ambience", "loop fire crackle campfire flames", 6.0),
]


class Track:
    def __init__(self, slug, duration, loop):
        self.random = Random(slug)
        self.samples = [0.0] * (round(RATE * duration) + (OVERLAP if loop else 0))
        self.loop = loop

    def tone(self, at, hz, level, decay, *, end=None, glide=0.04, attack=0.001):
        """A decaying partial with an optional exponential frequency sweep."""
        start = round(at * RATE)
        stop = min(len(self.samples), start + round(7 * decay * RATE))
        target = hz if end is None else end
        # Integral of instantaneous frequency keeps the phase continuous.
        bend = (hz - target) * glide
        for i in range(start, stop):
            t = (i - start) / RATE
            phase = target * t + (bend * (1 - exp(-t / glide)) if bend else 0)
            self.samples[i] += level * min(1, t / attack) * exp(-t / decay) * sin(tau * phase)

    def noise(self, at, low, high, level, decay, *, attack=0.001):
        """Band-limited friction or air using the difference of two low passes."""
        start = round(at * RATE)
        stop = min(len(self.samples), start + round(7 * decay * RATE))
        a, b = 1 - exp(-tau * low / RATE), 1 - exp(-tau * high / RATE)
        level *= sqrt(2000 / (high - low))
        slow = fast = 0.0
        rand = self.random.random
        for i in range(start, stop):
            white = rand() * 2 - 1
            slow += a * (white - slow)
            fast += b * (white - fast)
            t = (i - start) / RATE
            self.samples[i] += level * min(1, t / attack) * exp(-t / decay) * (fast - slow)

    def strike(self, at, pitch, level, decay, ratios):
        """A rigid object rings in several modes, with the high modes dying first."""
        for i, ratio in enumerate(ratios):
            self.tone(at, pitch * ratio, level / (1 + i * 0.7), decay / (1 + i * 0.34))

    def pcm(self, target_db):
        signal = self.samples
        if self.loop:
            # The first output sample follows the last sample in the original take.
            # Blend back into the head over 250 ms with equal-power gains.
            n = len(signal) - OVERLAP
            for i in range(OVERLAP):
                angle = i / (OVERLAP - 1) * pi / 2
                signal[i] = signal[n+i] * cos(angle) + signal[i] * sin(angle)
            del signal[n:]
        mean = sum(signal) / len(signal)
        for i, sample in enumerate(signal):
            fade = 1 if self.loop else min(1, i / 24, (len(signal) - 1 - i) / 576)
            signal[i] = (sample - mean) * fade
        rms = sqrt(sum(x * x for x in signal) / len(signal))
        if rms < 1e-6:
            raise ValueError("Silent source")
        # Match energy within each use case while retaining 3 dB of headroom.
        gain = 32768 * min(10 ** (target_db / 20) / rms, 10 ** (-3 / 20) / max(map(abs, signal)))
        return array("h", (round(x * gain) for x in signal))


def footstep(t, surface):
    bass = {"wood": 108, "stone": 134, "metal": 157, "gravel": 84, "grass": 70, "water": 90}
    # The toe rolls onto the surface just after the heel, with a softer attack.
    for at, strength in ((0, 1), (0.074, 0.49)):
        pitch = bass[surface] * strength ** 0.27
        t.tone(at, pitch * 1.8, 0.46 * strength, 0.042, end=pitch, glide=0.012)
        t.noise(at, 45, 420, 1.8 * strength, 0.058)
        if surface == "wood":
            t.strike(at, 146, 0.31 * strength, 0.047, (1, 1.56, 2.71, 4.2))
            t.noise(at, 340, 2900, 1.87 * strength, 0.021)
            t.noise(at + 0.009, 760, 1610, 0.93 * strength, 0.037)
        elif surface == "stone":
            t.noise(at, 760, 8000, 3.4 * strength, 0.011)
            t.strike(at, 892, 0.27 * strength, 0.013, (1, 1.38, 2.49))
            t.noise(at + 0.012, 170, 3000, 1.15 * strength, 0.034)
        elif surface == "metal":
            t.strike(at, 268, 0.31 * strength, 0.105, (1, 1.43, 2.65, 4.77, 7.36))
            t.noise(at, 1300, 8900, 2.8 * strength, 0.017)
            t.noise(at + 0.02, 240, 1500, 1.1 * strength, 0.073)
        else:
            high = {"gravel": 4900, "grass": 6500, "water": 2750}[surface]
            t.noise(at, 440, high, 1.64 * strength, 0.073, attack=0.027)
    u = t.random.uniform
    if surface == "gravel":
        for _ in range(42):
            start = u(0, 0.26)
            t.noise(start, 300, 6800, u(0.4, 2.2), 0.004)
            t.tone(start, u(510, 2050), 0.28, 0.006)
    elif surface == "grass":
        for _ in range(23):
            t.noise(u(0.02, 0.24), 2800, 10400, u(0.3, 1.2), 0.021, attack=0.012)
    elif surface == "water":
        t.noise(0.08, 110, 1460, 2.1, 0.095, attack=0.024)
        for _ in range(25):
            pitch = u(300, 1750)
            t.tone(u(0.05, 0.42), pitch, u(0.04, 0.18), 0.015, end=pitch * 1.4)


def foley(t, slug):
    u = t.random.uniform
    if slug == "door-creak":
        # A sticking hinge releases in uneven bursts as the door accelerates.
        t.noise(0, 50, 450, 0.65, 0.45, attack=0.18)
        at = 0
        while at < 1.08:
            pitch = 410 + 95 * sin(at * 6.4) + 18 * sin(at * 85)
            strength = u(0.35, 0.86) * sin(pi * at / 1.08) ** 0.5
            t.strike(at, pitch, strength, 0.031, (1, 1.98, 3.03, 4.1))
            t.noise(at, 160, 1900, 0.67, 0.012)
            at += u(0.012, 0.037) * (1.4 - sin(pi * at / 1.08))
        t.strike(1.08, 119, 0.41, 0.068, (1, 2.18, 3.04))
    elif slug == "door-latch":
        t.noise(0, 210, 4200, 1.4, 0.06, attack=0.03)
        for at, pitch, level in [(0, 690, 0.5), (0.088, 1680, 0.7), (0.156, 325, 1), (0.183, 985, 0.35)]:
            t.strike(at, pitch, level * 0.56, 0.022, (1, 1.83, 2.25))
            t.noise(at, 500, 7200, 3.9 * level, 0.013)
            t.noise(at, 65, 840, 1.5 * level, 0.031)
    elif slug == "keyring":
        for at in (0, 0.036, 0.088, 0.231, 0.283, 0.335, 0.447):
            for _ in range(3):
                t.strike(at + u(0, 0.018), u(1530, 3180), u(0.16, 0.46), 0.06, (1, 1.58, 2.23))
            t.noise(at, 2100, 10400, 2.1, 0.013)
    elif slug == "page-turn":
        t.noise(0, 830, 7700, 1.4, 0.15, attack=0.10)
        for at in (0.075, 0.135, 0.163, 0.30, 0.36):
            t.noise(at, 230, 1900, u(0.9, 2.1), 0.019)
        t.noise(0.335, 1450, 8900, 1.2, 0.062)
    else:
        for at, high, level in [(0, 1390, 1), (0.21, 2720, 0.72), (0.4, 1120, 1.23)]:
            t.noise(at, 180, high, level, 0.092, attack=0.095)
            t.noise(at + 0.048, 1900, 8400, level * 0.46, 0.076, attack=0.036)


def impact(t, slug):
    u = t.random.uniform
    if slug == "metal-clang":
        t.noise(0, 470, 9400, 3.3, 0.03)
        t.strike(0, 367, 0.75, 0.29, (1, 1.62, 2.64, 4.19, 6.28, 8.25))
        t.strike(0.007, 373, 0.38, 0.24, (1, 2.13, 5.97))
    elif slug == "stone-debris":
        t.noise(0, 52, 440, 3.3, 0.32)
        t.noise(0, 620, 5400, 1.05, 0.28)
        for _ in range(32):
            at = u(0, 1) ** 1.7
            level = u(0.25, 1.0) * (1 - at * 0.72)
            pitch = u(240, 1250)
            t.strike(at, pitch, 0.59 * level, 0.011, (1, 2.38, 3.9))
            t.noise(at, 85, pitch, 3.2 * level, 0.041)
            t.noise(at, 230, 3680, 4.7 * level, 0.017)
    elif slug == "wood-break":
        t.strike(0, 102, 0.93, 0.072, (1, 2.63, 4.78))
        t.noise(0, 110, 690, 2.8, 0.104)
        t.noise(0.039, 1100, 6500, 1.56, 0.055)
        for _ in range(19):
            at = u(0, 0.73) ** 2
            level = u(0.35, 1.25) * (1 - at)
            t.noise(at, 620, 5700, 3.8 * level, 0.008)
            t.noise(at, 90, 1500, 2.2 * level, 0.024)
            t.strike(at, u(180, 540), 0.47 * level, 0.017, (1, 1.84, 4.37))
    elif slug == "glass-shatter":
        t.noise(0, 700, 9200, 4.0, 0.119)
        t.strike(0, 1080, 0.95, 0.12, (1, 1.49, 2.41, 3.12))
        for _ in range(23):
            pitch, at = u(1650, 4600), u(0.1, 0.91) ** 2
            for bounce in range(3):
                t.strike(at, pitch, 0.49 ** (1 + bounce), 0.052, (1, 1.57, 2.44))
                at += u(0.106, 0.24) * 0.59 ** bounce
    else:
        t.tone(0, 197, 1.1, 0.151, end=51, glide=0.036)
        t.noise(0, 240, 4800, 2.3, 0.033)
        t.noise(0.014, 45, 320, 1.37, 0.117)
        t.noise(0.097, 160, 1020, 0.57, 0.068)


def interface(t, slug):
    notes, spacing, decay = {
        "ui-hover": ((710,), 0, 0.022),
        "ui-confirm": ((523.25, 784), 0.086, 0.061),
        "ui-cancel": ((493.88, 329.63), 0.072, 0.042),
        "ui-error": ((196, 196), 0.159, 0.064),
        "coin": ((1174.66, 1760), 0.089, 0.126),
        "quest-complete": ((392, 493.88, 587.33, 784, 987.77), 0.125, 0.217),
    }[slug]
    for i, hz in enumerate(notes):
        at = spacing * i
        t.tone(at, hz, 1, decay, attack=0.005)
        t.tone(at, hz * 2.003, 0.22, decay * 0.62)
        if slug == "ui-error":
            t.tone(at, hz * 1.065, 0.65, decay)
            t.tone(at, hz * 3, 0.32, decay)
        if slug == "coin":
            t.tone(at, hz * 2.83, 0.19, 0.069)
        if slug == "quest-complete":
            t.tone(at + 0.069, hz / 2, 0.38, 0.18, attack=0.04)


def electronic(t, slug):
    if slug == "laser-zap":
        t.noise(0, 1000, 9800, 1.7, 0.026)
        t.tone(0, 2010, 1.0, 0.094, end=82, glide=0.046)
        t.tone(0.047, 1610, 0.34, 0.087, end=116)
    elif slug == "shield":
        t.noise(0, 430, 7400, 0.74, 0.268, attack=0.17)
        for hz in (147, 220.5, 294, 371, 588):
            t.tone(0, hz / 4, 0.45, 0.31, end=hz, glide=0.086, attack=0.19)
        t.strike(0.316, 880, 0.16, 0.245, (1, 1.5, 2))
    elif slug == "scanner":
        for delay, scale in ((0, 1.0), (0.275, 0.31), (0.552, 0.15), (0.847, 0.066)):
            t.tone(delay, 852, scale, 0.13, end=904, glide=0.012, attack=0.008)
            t.tone(delay, 1810, 0.25 * scale, 0.067)
    else:
        t.noise(0, 97, 1600, 2.1, 0.38, attack=0.56)
        t.noise(0.27, 1600, 8600, 0.68, 0.22, attack=0.30)
        for hz in (172, 175, 344):
            t.tone(0, hz, 0.53, 0.43, end=hz * 0.29, glide=0.62, attack=0.55)


def ambience(t, slug):
    u = t.random.uniform
    length = len(t.samples) / RATE
    low, high = {"creek": (212, 3600), "rain": (1700, 9100),
                 "wind": (48, 470), "campfire": (68, 370)}[slug]
    t.noise(0, low, high, 0.84, 40)
    t.noise(0, low / 2, high / 3, 0.59, 40)
    # Slow, nonperiodic changes in the bed leave space for individual sounds.
    depth = 0.36 if slug == "wind" else 0.11
    for i, sample in enumerate(t.samples):
        sec = i / RATE
        t.samples[i] = sample * (1 + depth * (sin(1.71 * sec) + 0.68 * sin(3.51 * sec)))
    if slug == "wind":
        for at in (0.25, 2.46, 4.9):
            t.noise(at, 390, 2300, 0.55, 0.69, attack=0.65)
            t.tone(at, u(370, 415), 0.047, 0.68, end=u(260, 340), glide=1.05, attack=0.64)
        return
    density = {"creek": 92, "rain": 72, "campfire": 15}[slug]
    for _ in range(round(length * density)):
        at = u(0, length)
        if slug == "creek":
            pitch = u(15, 48) ** 2
            t.tone(at, pitch, u(0.046, 0.29), u(0.012, 0.03), end=pitch * u(1.18, 1.68), glide=0.019)
        elif slug == "rain":
            t.noise(at, 560, 7260, u(0.45, 1.75), u(0.002, 0.012))
            t.tone(at, u(204, 930), 0.12, 0.011)
        else:
            level = u(0.24, 1.25)
            t.noise(at, 710, 7600, level, u(0.002, 0.013))
            t.tone(at, u(360, 810), level * 0.34, 0.012, end=104, glide=0.005)


def synthesize(clip):
    slug, title, category, words, duration = clip
    tags = words.split()
    track = Track(slug, duration, "loop" in tags)
    recipe = {"Footsteps": footstep, "Foley": foley, "Impacts": impact,
              "Interface": interface, "Sci-fi": electronic, "Ambience": ambience}[category]
    recipe(track, slug.removeprefix("footstep-"))
    samples = track.pcm({"Ambience": -25, "Interface": -22}.get(category, -19))
    peak = max(map(abs, samples))
    rms = sqrt(sum(x*x for x in samples) / len(samples))
    if not (0 < rms < peak < 32767 and len(samples) == round(duration * RATE)):
        raise ValueError(f"Invalid levels or length for {slug}")
    edges = [i * len(samples) // 48 for i in range(49)]
    waveform = [round(max(map(abs, samples[start:end])) / peak, 4)
                for start, end in zip(edges, edges[1:])]
    if sys.byteorder != "little":
        samples.byteswap()
    result = BytesIO()
    with wave.open(result, "wb") as wav:
        wav.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        wav.writeframes(samples.tobytes())
    data = result.getvalue()
    return dict(id=slug, title=title, category=category, tags=tags, duration=len(samples) / RATE,
                peakDb=round(20 * log10(peak / 32768), 2), rmsDb=round(20 * log10(rms / 32768), 2),
                waveform=waveform, sha256=sha256(data).hexdigest()), data


def build(folder):
    folder.mkdir(exist_ok=True, parents=True)
    catalog = []
    with TemporaryDirectory(dir=folder, prefix=".render-") as workspace:
        stage = Path(workspace)
        for clip in CLIPS:
            entry, data = synthesize(clip)
            catalog.append(entry)
            (stage / (entry["id"] + ".wav")).write_bytes(data)
        for key in ("id", "sha256"):
            if len({entry[key] for entry in catalog}) != len(catalog):
                raise ValueError(f"Duplicate library {key}")
        for path in stage.glob("*.wav"):
            path.replace(folder / path.name)
        (stage / "catalog.json").write_text(json.dumps(catalog, indent=2, allow_nan=False) + "\n")
        (stage / "catalog.json").replace(folder / "catalog.json")
    print(f"Rendered {len(catalog)} original sound effects at {RATE} Hz")


if __name__ == "__main__":
    build(Path("/output/library"))
