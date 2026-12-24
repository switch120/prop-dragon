/** Pure mono PCM helpers. Inputs are full-scale floats and sample rates are Hz. */
export interface Analysis {
  duration: number; // seconds
  rmsDb: number;   // dBFS, with silence at -120
  peakDb: number;  // dBFS
  brightness: number; // 0..1, effective frequency relative to 12 kHz
  attack: number;  // seconds to the first 5 ms block within 3 dB of the loudest
  bands: number[]; // normalized amplitudes from low to high
  envelope: number[]; // normalized amplitudes in equal time intervals
}

export interface FitOptions {
  duration: number; // seconds
  rmsDb: number;    // dBFS
  pitch: number;    // semitones, limited to two octaves in either direction
}

const floorDb = -120;
const finite = (x: number) => Number.isFinite(x) ? x : 0;
const db = (level: number) => Math.max(floorDb, 20 * Math.log10(level));
function normalizePower(power: number[]) {
  const total = power.reduce((sum, x) => sum + x, 0);
  return power.map(x => total ? Math.sqrt(x / total) : 0);
}

/** Analyze without retaining PCM or allocating buffers proportional to clip length. */
export function analyze(samples: Float32Array, sampleRate: number): Analysis {
  const count = Number.isFinite(sampleRate) && sampleRate >= 1 ? samples.length : 0;
  const step = Math.max(1, Math.round(sampleRate * 0.005));
  const crossovers = [125, 250, 500, 1000, 2000, 4000, 8000];
  const coefficients = crossovers.map(hz => 1 - Math.exp(-2 * Math.PI * hz / sampleRate));
  const low = crossovers.map(() => 0);
  const power = new Array<number>(crossovers.length + 1).fill(0);
  const envelope = new Array<number>(16).fill(0);
  let energy = 0, peak = 0, slope = 0, previous = 0;
  let block = 0, loudest = 0;
  for (let i = 0; i < count; i++) {
    const x = finite(samples[i]);
    peak = Math.max(peak, Math.abs(x));
    const squared = x * x;
    energy += squared;
    envelope[Math.floor(i * envelope.length / count)] += squared;
    if (i) slope += (x - previous) ** 2;
    previous = x;
    block += squared;
    if ((i + 1) % step === 0 || i + 1 === count) {
      loudest = Math.max(loudest, block);
      block = 0;
    }
    // Differences between adjacent low-pass filters form overlapping bands.
    let last = 0;
    for (let j = 0; j < low.length; j++) {
      low[j] += coefficients[j] * (x - low[j]);
      power[j] += (low[j] - last) ** 2;
      last = low[j];
    }
    power[low.length] += (x - last) ** 2;
  }
  // Find the onset, including any leading silence. Ignore isolated low-level noise.
  let attack = 0;
  for (let i = 0; loudest > 0 && i < count; i += step) {
    let sum = 0;
    for (let j = i; j < Math.min(i + step, count); j++) sum += finite(samples[j]) ** 2;
    if (sum >= loudest / 2) { attack = i / sampleRate; break; }
  }
  // A sinusoid's first-difference RMS is 2 sin(pi f / sampleRate) times its RMS.
  const hz = energy ? Math.asin(Math.min(1, Math.sqrt(slope / (4 * energy)))) * sampleRate / Math.PI : 0;
  return {
    duration: count ? count / sampleRate : 0, peakDb: db(peak),
    rmsDb: db(Math.sqrt(energy / Math.max(1, count))), brightness: Math.min(1, hz / 12000),
    attack, bands: normalizePower(power), envelope: normalizePower(envelope),
  };
}

function overlap(a: number[], b: number[]) {
  let dot = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) dot += a[i] * b[i];
  return Math.min(1, dot);
}

/** Acoustic resemblance, 0..1. Loudness counts less than timbre and timing. */
export function similarity(a: Analysis, b: Analysis): number {
  if (a.rmsDb <= floorDb || b.rmsDb <= floorDb) return a.rmsDb === b.rmsDb ? 1 : 0;
  const ratio = (x: number, y: number, pad: number) => Math.abs(Math.log2((x + pad) / (y + pad)));
  const distance =
    2 * (1 - overlap(a.bands, b.bands)) + 1.4 * (1 - overlap(a.envelope, b.envelope))
    + 0.27 * ratio(a.brightness, b.brightness, 0.005)
    + 0.25 * ratio(a.duration, b.duration, 0.05)
    + 0.08 * ratio(a.attack, b.attack, 0.02)
    + 0.012 * Math.abs((a.peakDb - a.rmsDb) - (b.peakDb - b.rmsDb))
    + 0.004 * Math.abs(a.rmsDb - b.rmsDb);
  return distance < 1e-10 ? 1 : finite(Math.exp(-distance));
}

// For a pitch increase, suppress frequencies that would fold below Nyquist.
// Tabulate a short windowed sinc once per pitch, including fractional delays.
function reader(samples: Float32Array, speed: number) {
  if (speed === 1) return (i: number) => finite(samples[i]);
  const phases = 128, radius = 8, cutoff = Math.min(1, 1 / speed);
  const weights = new Float32Array(phases * radius * 2);
  for (let phase = 0; phase < phases; phase++) {
    let sum = 0;
    const base = phase * radius * 2;
    for (let k = 0; k < 2 * radius; k++) {
      const x = k - radius + 1 - phase / phases;
      const t = x * Math.PI * cutoff;
      const w = (t ? Math.sin(t) / t : 1) * (0.5 + 0.5 * Math.cos(Math.PI * x / radius));
      weights[base + k] = w;
      sum += w;
    }
    for (let k = 0; k < 2 * radius; k++) weights[base + k] /= sum;
  }
  return (position: number) => {
    const start = Math.floor(position);
    const base = Math.floor((position - start) * phases) * radius * 2;
    let value = 0;
    for (let k = 0; k < 2 * radius; k++) value += finite(samples[start - radius + 1 + k]) * weights[base + k];
    return value;
  };
}

// Match waveform phase over the existing tail of the previous grain. Search
// a narrow neighborhood of the ideal timeline so transients stay in order.
function align(source: Float32Array, output: Float32Array, offset: number, ideal: number,
               latest: number, speed: number, hop: number, rate: number) {
  const radius = Math.min(Math.round(rate * 0.007), Math.floor(hop * speed / 2));
  if (!radius) return ideal;
  const lo = Math.max(0, ideal - radius), hi = Math.min(latest, ideal + radius);
  const stride = Math.max(1, Math.round(rate / 10000));
  const spacing = Math.max(1, Math.ceil(hop / 64));
  let best = ideal, cost = Infinity;
  const evaluate = (at: number) => {
    let error = 0, energy = 0;
    for (let j = 0; j < hop; j += spacing) {
      const x = finite(source[at + Math.round(j * speed)]);
      const y = output[offset + j];
      error += (x - y) ** 2;
      energy += x * x + y * y;
    }
    const score = error / (energy + 1e-16) + 0.01 * ((at - ideal) / radius) ** 2;
    if (score < cost) { best = at; cost = score; }
  };
  evaluate(ideal);
  for (let i = lo; i <= hi; i += stride) evaluate(i);
  const coarse = best;
  for (let i = Math.max(lo, coarse - stride + 1); i <= Math.min(hi, coarse + stride - 1); i++) evaluate(i);
  return best;
}

function render(samples: Float32Array, out: Float32Array, rate: number, speed: number) {
  const read = reader(samples, speed);
  const natural = Math.round(samples.length / speed);
  if (out.length === natural) {
    for (let i = 0; i < out.length; i++) out[i] = read(i * speed);
    return;
  }
  // Overlap-add grains at the requested pitch. Their centers follow the
  // target duration independently, without retriggering the entire clip.
  const hop = Math.max(1, Math.min(Math.round(rate * 0.02), Math.floor(out.length / 2), Math.floor(natural / 2)));
  const blend = new Float32Array(hop);
  for (let i = 0; i < hop; i++) blend[i] = 0.5 - 0.5 * Math.cos(Math.PI * i / hop);
  for (let offset = 0; offset < out.length; offset += hop) {
    const width = Math.min(hop * 2, out.length - offset);
    const latest = Math.max(0, samples.length - Math.ceil(speed * width));
    const ideal = Math.round(latest * offset / Math.max(1, out.length - width));
    const start = offset ? align(samples, out, offset, ideal, latest, speed, hop, rate) : 0;
    for (let j = 0; j < width; j++) {
      const x = read(start + j * speed);
      const mix = offset && j < hop ? blend[j] : 1;
      out[offset + j] += mix * (x - out[offset + j]);
    }
    if (offset + width === out.length) break;
  }
}

/** Return a fresh mono buffer. A soft peak limit takes priority over impossible
 * RMS targets. Invalid or excessive requests (>16M frames) return an empty buffer. */
export function fit(samples: Float32Array, sampleRate: number, options: FitOptions): Float32Array {
  const size = Math.round(options.duration * sampleRate);
  if (!(sampleRate >= 1 && size > 0 && size <= 2 ** 24)) return new Float32Array();
  const out = new Float32Array(size);
  if (!samples.length || size < 3 || options.rmsDb <= floorDb) return out;
  const speed = 2 ** (Math.max(-24, Math.min(24, finite(options.pitch))) / 12);
  render(samples, out, sampleRate, speed);
  const fade = Math.max(1, Math.min(Math.round(sampleRate * 0.003), Math.floor(size / 3)));
  for (let i = 0; i < fade; i++) {
    const gain = 0.5 - 0.5 * Math.cos(Math.PI * i / fade);
    out[i] *= gain;
    out[size - 1 - i] *= gain;
  }
  let energy = 0;
  for (let i = 0; i < size; i++) energy += finite(out[i]) ** 2;
  if (!energy) return out.fill(0);
  const target = 10 ** (Math.min(0, Number.isFinite(options.rmsDb) ? options.rmsDb : -18) / 20);
  const gain = target / Math.sqrt(energy / size);
  for (let i = 0; i < size; i++) {
    const x = finite(out[i]) * gain;
    const excess = Math.abs(x) - 0.86;
    out[i] = excess <= 0 ? x : Math.sign(x) * (0.86 + 0.115 * excess / (0.115 + excess));
  }
  return out;
}
