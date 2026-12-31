// Detección de beats sin dependencias: flujo espectral, autocorrelación para el tempo
// y programación dinámica para ubicar cada beat. Son funciones puras, sin DOM.

const TARGET_RATE = 11025;
const FFT_SIZE = 512;
const HOP = 128;

export function median(values) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = (-2 * Math.PI) / len;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(step * k);
      const wi = Math.sin(step * k);
      for (let a = k; a < n; a += len) {
        const b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
      }
    }
  }
}

function decimate(samples, rate) {
  const factor = Math.max(1, Math.round(rate / TARGET_RATE));
  const out = new Float32Array(Math.floor(samples.length / factor));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let j = 0; j < factor; j++) sum += samples[i * factor + j];
    out[i] = sum / factor;
  }
  return { data: out, rate: rate / factor };
}

/** Curva de ataques normalizada, un valor por cuadro. */
export function onsetEnvelope(samples, sampleRate) {
  const { data, rate } = decimate(samples, sampleRate);
  const frames = Math.max(0, Math.floor((data.length - FFT_SIZE) / HOP) + 1);
  const window = Float32Array.from({ length: FFT_SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_SIZE));
  const bins = FFT_SIZE / 2;
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  let prev = new Float32Array(bins);
  let cur = new Float32Array(bins);
  const flux = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < FFT_SIZE; i++) {
      re[i] = data[f * HOP + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    let sum = 0;
    for (let b = 1; b < bins; b++) {
      cur[b] = Math.log1p(10 * Math.hypot(re[b], im[b]));
      const rise = cur[b] - prev[b];
      // Los graves (bombo y bajo) pesan más: son los que marcan el pulso.
      if (rise > 0) sum += rise * (b < 10 ? 3 : 1);
    }
    flux[f] = f ? sum : 0;
    [prev, cur] = [cur, prev];
  }
  const fps = rate / HOP;
  const radius = Math.round(fps * 0.4);
  const env = new Float32Array(frames);
  let acc = 0;
  let sq = 0;
  let lo = 0;
  let hi = 0;
  for (let f = 0; f < frames; f++) {
    while (hi < Math.min(frames, f + radius + 1)) acc += flux[hi++];
    while (lo < f - radius) acc -= flux[lo++];
    env[f] = Math.max(0, flux[f] - acc / (hi - lo));
    sq += env[f] * env[f];
  }
  const rms = Math.sqrt(sq / Math.max(1, frames)) || 1;
  for (let f = 0; f < frames; f++) env[f] /= rms;
  // El ataque se nota cuando entra en la segunda mitad de la ventana.
  return { env, fps, offset: (FFT_SIZE * 0.68) / rate };
}

function estimatePeriod(env, fps) {
  const minLag = Math.floor((60 / 200) * fps);
  const maxLag = Math.ceil((60 / 55) * fps);
  const ac = new Float32Array(maxLag * 2 + 2);
  for (let lag = minLag - 1; lag < ac.length; lag++) {
    let sum = 0;
    for (let i = lag; i < env.length; i++) sum += env[i] * env[i - lag];
    ac[lag] = sum / Math.max(1, env.length - lag);
  }
  let best = minLag;
  let bestScore = -Infinity;
  const score = (lag) => {
    const octaves = Math.log2((60 * fps) / lag / 118);
    const dbl = Math.max(ac[2 * lag - 1] || 0, ac[2 * lag], ac[2 * lag + 1] || 0);
    return (ac[lag] + 0.5 * dbl) * Math.exp(-0.5 * (octaves / 0.8) ** 2);
  };
  for (let lag = minLag; lag <= maxLag; lag++) {
    const s = score(lag);
    if (s > bestScore) {
      bestScore = s;
      best = lag;
    }
  }
  const [a, b, c] = [ac[best - 1], ac[best], ac[best + 1]];
  const den = a - 2 * b + c;
  const shift = den ? (0.5 * (a - c)) / den : 0;
  return best + Math.max(-0.5, Math.min(0.5, shift));
}

function trackBeats(env, period) {
  const n = env.length;
  const score = new Float32Array(n);
  const back = new Int32Array(n).fill(-1);
  const from = Math.round(period * 2);
  const to = Math.max(1, Math.round(period / 2));
  const penalty = new Float32Array(from + 1);
  for (let d = to; d <= from; d++) penalty[d] = 100 * Math.log(d / period) ** 2;
  for (let i = 0; i < n; i++) {
    let best = 0;
    for (let d = to; d <= from && i - d >= 0; d++) {
      const s = score[i - d] - penalty[d];
      if (s > best) {
        best = s;
        back[i] = i - d;
      }
    }
    score[i] = env[i] + best;
  }
  let end = n - 1;
  for (let i = Math.max(0, n - Math.round(period)); i < n; i++) if (score[i] > score[end]) end = i;
  const beats = [];
  for (let i = end; i >= 0; i = back[i]) beats.push(i);
  return beats.reverse();
}

// Regresión local: saca el temblor de cuantizar en cuadros sin perder cambios de tempo.
function smooth(beats, radius = 6) {
  return beats.map((_, i) => {
    const lo = Math.max(0, i - radius);
    const hi = Math.min(beats.length - 1, i + radius);
    const n = hi - lo + 1;
    if (n < 4) return beats[i];
    const { slope, intercept } = linearFit(
      Array.from({ length: n }, (_, k) => lo + k),
      beats.slice(lo, hi + 1),
    );
    return intercept + slope * i;
  });
}

function linearFit(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den ? num / den : 0;
  return { slope, intercept: my - slope * mx };
}

/** Analiza audio mono y devuelve { bpm, beats: [segundos], strengthAt(segundos) }. */
export function analyzeBeats(samples, sampleRate) {
  const { env, fps, offset } = onsetEnvelope(samples, sampleRate);
  if (env.length < fps * 4) throw new Error('El audio es demasiado corto para armar un ritmo.');
  if (!env.some((v) => v > 0)) throw new Error('No encontré ritmo en ese audio.');
  const period = estimatePeriod(env, fps);
  const beats = smooth(trackBeats(env, period)).map((f) => f / fps + offset);
  if (beats.length < 8) throw new Error('No pude encontrar un pulso claro en ese audio.');
  const bpm = 60 / median(beats.slice(1).map((b, i) => b - beats[i]));
  const strengthAt = (t) => {
    const c = Math.round((t - offset) * fps);
    let max = 0;
    for (let i = Math.max(0, c - 3); i <= Math.min(env.length - 1, c + 3); i++) max = Math.max(max, env[i]);
    return max;
  };
  return { bpm, beats, strengthAt };
}

/** Deduce tempo y fase de los toques del jugador. */
export function fitTaps(taps) {
  if (taps.length < 4) return null;
  let period = median(taps.slice(1).map((t, i) => t - taps[i]));
  if (!(period > 0.2 && period < 2)) return null;
  const index = [0];
  for (let i = 1; i < taps.length; i++) index.push(index[i - 1] + Math.max(1, Math.round((taps[i] - taps[i - 1]) / period)));
  period = linearFit(index, taps).slope;
  // Casi toda la música tiene un tempo entero.
  const bpm = 60 / period;
  if (Math.abs(bpm - Math.round(bpm)) < 0.7) period = 60 / Math.round(bpm);
  const phase = median(taps.map((t, i) => t - index[i] * period));
  const error = Math.sqrt(taps.reduce((s, t, i) => s + (t - index[i] * period - phase) ** 2, 0) / taps.length);
  return { period, phase, bpm: 60 / period, error };
}

/** Grilla regular de beats entre dos tiempos. */
export function beatGrid(phase, period, from, to) {
  const beats = [];
  for (let k = Math.ceil((from - phase) / period); phase + k * period <= to; k++) beats.push(phase + k * period);
  return beats;
}
