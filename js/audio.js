import { analyzeBeats } from './beat.js';

let ctx = null;

/** Hay que llamarla desde un toque: los celulares arrancan el audio en silencio. */
export function unlockAudio() {
  // En iPhone, "playback" hace que suene aunque el interruptor esté en silencio.
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume();
  return ctx;
}

/** Libera el audio para no pisar a la app de música que suena de fondo. */
export function releaseAudio() {
  ctx?.close();
  ctx = null;
  if (navigator.audioSession) navigator.audioSession.type = 'ambient';
}

function toMono(buffer) {
  const mono = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += data[i] / buffer.numberOfChannels;
  }
  return mono;
}

export async function decodeSong(arrayBuffer) {
  let buffer;
  try {
    buffer = await unlockAudio().decodeAudioData(arrayBuffer);
  } catch {
    throw new Error('Este navegador no puede leer ese audio. Probá con un mp3 o m4a.');
  }
  await new Promise((r) => setTimeout(r)); // deja pintar el "cargando"
  return { buffer, ...analyzeBeats(toMono(buffer), buffer.sampleRate) };
}

/** Segundo donde arranca el tramo de `length` segundos con más ritmo. */
export function liveliestStart({ buffer, beats, strengthAt }, length) {
  const power = beats.map(strengthAt);
  let best = 0;
  let bestSum = -1;
  for (let i = 0, end = 0, sum = 0; i < beats.length; i++) {
    while (end < beats.length && beats[end] < beats[i] + length) sum += power[end++];
    if (i % 4 === 0 && beats[i] + length <= buffer.duration && sum > bestSum) {
      bestSum = sum;
      best = beats[i];
    }
    sum -= power[i];
  }
  return best;
}

/** Reproduce un AudioBuffer y dice en qué segundo de la canción va, tal como se escucha. */
export class BufferSource {
  constructor(buffer, position) {
    this.buffer = buffer;
    this.position = position; // negativo: silencio de cuenta regresiva
    this.playing = false;
  }

  async play() {
    const audio = unlockAudio();
    // En iPhone resume() a veces no contesta nunca: se espera un poco y se sigue igual.
    if (audio.state !== 'running') await Promise.race([audio.resume(), new Promise((done) => setTimeout(done, 800))]).catch(() => {});
    this.wall = null;
    this.seen = null;
    this.#start(audio);
  }

  #start(audio) {
    this.gain = audio.createGain();
    this.gain.connect(audio.destination);
    this.node = audio.createBufferSource();
    this.node.buffer = this.buffer;
    this.node.connect(this.gain);
    const begin = audio.currentTime + 0.08;
    this.gain.gain.setValueAtTime(0.0001, begin);
    this.gain.gain.linearRampToValueAtTime(0.85, begin + (this.position > 0 ? 0.4 : 0.01));
    this.origin = begin - this.position;
    this.node.start(begin + Math.max(0, -this.position), Math.max(0, this.position));
    this.smooth = null;
    this.playing = true;
  }

  time() {
    if (!this.playing) return this.position;
    const now = performance.now() / 1000;
    if (this.wall) return this.wall.value + now - this.wall.now;
    // El reloj de audio del iPhone puede quedar congelado aunque diga "running".
    // La partida no puede depender de eso: si no avanza, sigue con el reloj de la página.
    if (this.seen?.clock !== ctx.currentTime) this.seen = { clock: ctx.currentTime, now };
    else if (now - this.seen.now > 0.4) {
      this.wall = { now: this.seen.now, value: this.smooth?.value ?? this.position };
      return this.time();
    }
    const raw = ctx.currentTime - this.origin - (ctx.outputLatency || ctx.baseLatency || 0);
    // currentTime avanza a saltos; se interpola con el reloj de la página.
    if (!this.smooth) this.smooth = { now, value: raw };
    const guess = this.smooth.value + (now - this.smooth.now);
    const drift = raw - guess;
    this.smooth = { now, value: Math.abs(drift) > 0.06 ? raw : guess + drift * 0.05 };
    return this.smooth.value;
  }

  /** Con el audio trabado, un toque alcanza para abrir uno nuevo y retomar la música donde va. */
  async revive() {
    if (!this.wall || !this.playing || this.reviving) return;
    this.reviving = true;
    const stuck = ctx;
    ctx = null;
    const audio = unlockAudio();
    stuck?.close().catch(() => {});
    for (let i = 0; i < 20 && audio.currentTime === 0; i++) await new Promise((done) => setTimeout(done, 50));
    if (this.playing && audio.currentTime > 0) {
      this.position = this.time() + 0.08;
      this.wall = null;
      this.seen = null;
      this.#start(audio);
    }
    this.reviving = false;
  }

  pause() {
    if (!this.playing) return;
    this.position = this.wall ? this.time() : ctx.currentTime - this.origin;
    this.playing = false;
    this.node.stop();
    this.node.disconnect();
    this.gain.disconnect();
  }

  stop() {
    if (!this.playing) return;
    this.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    this.node.stop(ctx.currentTime + 0.4);
    this.playing = false;
  }
}

/** Reloj para música que suena en otra app: no emite ni un sonido. */
export class ClockSource {
  constructor() {
    this.origin = performance.now() / 1000;
  }
  async play() {}
  time() {
    return performance.now() / 1000 - this.origin;
  }
  pause() {}
  stop() {}
}

function voice(type, from, to, len, peak, delay = 0) {
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + len);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(peak, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, t + len);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + len + 0.02);
}

const ready = () => ctx && ctx.state === 'running';

/** Goma mojada al atajar, bajito para no tapar la canción. */
export function squeak(strong) {
  if (!ready()) return;
  voice('sine', strong ? 1100 : 800, strong ? 1900 : 1200, 0.07, strong ? 0.12 : 0.08);
}

export function splash() {
  if (!ready()) return;
  const t = ctx.currentTime;
  const source = ctx.createBufferSource();
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.35), ctx.sampleRate);
  buffer.getChannelData(0).forEach((_, i, a) => (a[i] = (Math.random() * 2 - 1) * (1 - i / a.length) ** 2));
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(3200, t);
  filter.frequency.exponentialRampToValueAtTime(500, t + 0.3);
  const gain = ctx.createGain();
  gain.gain.value = 0.35;
  source.buffer = buffer;
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start(t);
  voice('sine', 700, 120, 0.2, 0.22);
}

/** La rejilla se traga el jabón. */
export function gulp() {
  if (!ready()) return;
  voice('sine', 420, 70, 0.22, 0.35);
  voice('sine', 110, 380, 0.16, 0.3, 0.24);
  voice('triangle', 260, 60, 0.2, 0.2, 0.42);
}

/** Tema propio sintetizado, funk burbujeante: siempre hay algo para tocar, incluso sin internet. */
export async function renderDemo() {
  const rate = 44100;
  const bpm = 104;
  const beat = 60 / bpm;
  const bars = 24;
  const off = new OfflineAudioContext(1, Math.ceil(rate * (bars * 4 * beat + 1.2)), rate);
  const master = off.createDynamicsCompressor();
  master.connect(off.destination);
  const noise = off.createBuffer(1, rate / 2, rate);
  noise.getChannelData(0).forEach((_, i, a) => (a[i] = Math.random() * 2 - 1));
  const env = (t, peak, len) => {
    const g = off.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    g.connect(master);
    return g;
  };
  const tone = (t, freq, len, peak, type, to, sweep = 0.6) => {
    const o = off.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + len * sweep);
    o.connect(env(t, peak, len));
    o.start(t);
    o.stop(t + len);
  };
  const hiss = (t, len, peak, freq) => {
    const s = off.createBufferSource();
    s.buffer = noise;
    const f = off.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = freq;
    s.connect(f).connect(env(t, peak, len));
    s.start(t, 0, len);
  };
  const midi = (n) => 440 * 2 ** ((n - 69) / 12);
  // Gota de agua: un seno que sube de golpe.
  const drop = (t, note, peak = 0.2) => tone(t, midi(note) * 0.55, 0.14, peak, 'sine', midi(note), 0.3);
  const roots = [40, 40, 45, 43];
  const hook = [76, null, null, 79, null, 83, null, 81, 79, null, 76, null, 74, null, 71, null];
  for (let bar = 0; bar < bars; bar++) {
    const t0 = 0.1 + bar * 4 * beat;
    const root = roots[bar % 4];
    for (let b = 0; b < 4; b++) {
      tone(t0 + b * beat, 140, 0.22, 0.95, 'sine', 45);
      if (b % 2) hiss(t0 + b * beat, 0.14, 0.4, 1500);
      hiss(t0 + (b + 0.5) * beat, 0.07, 0.17, 6500);
      hiss(t0 + (b + 0.25) * beat, 0.03, 0.07, 8000);
    }
    // Bajo con saltos de octava.
    for (const [s, n] of [[0, 0], [0.75, 12], [1.5, 0], [2.25, 7], [2.75, 10], [3.5, 12]]) {
      tone(t0 + s * beat, midi(root + n), beat * 0.4, 0.36, 'sawtooth', midi(root + n) * 0.97);
      tone(t0 + s * beat, midi(root + n), beat * 0.45, 0.3, 'triangle');
    }
    if (bar >= 2) for (const s of [0.5, 2.5]) for (const n of [24, 27, 31]) tone(t0 + s * beat, midi(root + n), 0.12, 0.05, 'square');
    if (bar >= 4) hook.forEach((n, i) => n !== null && drop(t0 + (i * beat) / 4, n + (root - 40)));
    if (bar >= 12 && bar % 2) for (let i = 0; i < 6; i++) drop(t0 + 3 * beat + (i * beat) / 6, 84 + i * 2, 0.08);
  }
  return off.startRendering();
}
