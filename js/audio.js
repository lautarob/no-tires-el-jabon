// Efectos, eco de vestuario y voz. El juego nunca espera al audio: si el celular no lo
// deja arrancar, la partida sigue y se reintenta en el próximo toque.
import { Music } from './music.js';
import { CACHO, LAUGHS, PHRASES, voiceFile } from './phrases.js';

const FILES = {
  step: 4, flop: 4, drip: 3, slip: 2, squish: 3, thud: 2,
  shower: 0, slide: 0, gulp: 0, breath: 0, hug: 0, scrub: 0, splash: 0,
};
const raw = {}; // mp3 bajados, sin decodificar
const buffers = {};
const LOOPS = ['shower', 'breath', 'scrub', 'slide'];

// Voz de Cacho: queda comprimida en memoria y se decodifica recién al decirla.
const voices = {};
const loadVoice = (text) =>
  (voices[text] ??= fetch(`assets/voz/${voiceFile(text)}.mp3`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
    .catch(() => {
      delete voices[text]; // se vuelve a pedir en la próxima
      return null;
    }));

/** Después del primer toque: baja todo, empezando por lo que se dice al arrancar. */
export function preloadVoices() {
  for (const text of [...CACHO.flatMap((kind) => PHRASES[kind]), ...LAUGHS]) loadVoice(text);
}

/** Baja los sonidos sin bloquear el inicio. */
export function preloadSounds() {
  for (const [name, n] of Object.entries(FILES)) {
    const names = n ? Array.from({ length: n }, (_, i) => `${name}${i + 1}`) : [name];
    for (const file of names) {
      raw[file] ??= fetch(`assets/sfx/${file}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null);
    }
  }
}

// Safari viejo solo entiende la versión con callbacks.
const decode = (ctx, data) => new Promise((done, fail) => ctx.decodeAudioData(data, done, fail)?.catch?.(fail));

// Los mp3 traen un silencio en las puntas: se recorta y se funde el final con el comienzo.
function seamless(ctx, buffer) {
  const edge = Math.floor(ctx.sampleRate * 0.06);
  const fade = Math.floor(ctx.sampleRate * 0.12);
  const length = buffer.length - edge * 2 - fade;
  const out = ctx.createBuffer(buffer.numberOfChannels, length, buffer.sampleRate);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const from = buffer.getChannelData(c);
    const to = out.getChannelData(c);
    for (let i = 0; i < length; i++) to[i] = from[edge + i];
    for (let i = 0; i < fade; i++) to[i] = to[i] * (i / fade) + from[edge + length + i] * (1 - i / fade);
  }
  return out;
}

export class Sound {
  constructor(mode) {
    this.mode = mode;
    this.voiceOn = true;
    this.loops = {};
    this.#open();
  }

  // Hay que llamarla desde un toque.
  #open() {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // suena aunque el iPhone esté en silencio
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    const ctx = new Context({ latencyHint: 'interactive' });
    this.ctx = ctx;
    ctx.resume().catch(() => {});
    ctx.onstatechange = () => this.revive(); // una llamada o Siri cortan el audio: se retoma solo
    this.voice = null;
    this.master = ctx.createGain();
    // Limitador: música y efectos juntos no saturan el parlante.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -8;
    limit.knee.value = 4;
    limit.ratio.value = 16;
    limit.attack.value = 0.002;
    limit.release.value = 0.16;
    this.master.connect(limit).connect(ctx.destination);
    // Eco corto y brillante, de cuarto azulejado.
    const length = ctx.sampleRate * 1.5;
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (const c of [0, 1]) {
      const d = impulse.getChannelData(c);
      for (let i = 0; i < length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-i / length) * 6.5);
      for (const ms of [11, 19, 27, 41, 58]) d[Math.floor((ms + c * 3) * ctx.sampleRate * 0.001)] += 0.8;
    }
    this.room = ctx.createConvolver();
    this.room.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.34;
    this.room.connect(wet).connect(this.master);
    this.mode = this.music?.mode ?? this.mode; // si se rehace, sigue el mismo tema
    // La música pasa por acá para bajar mientras Cacho habla.
    this.duck = ctx.createGain();
    this.duck.connect(this.master);
    this.music = new Music(ctx, this.duck, this.mode);
    this.music.volume.gain.value = 0.62; // que se oigan los pasos y a Cacho
    this.loops = {};
    this.checked = { clock: 0, at: performance.now() };
    this.#decode(ctx);
  }

  async #decode(ctx) {
    await Promise.all(
      Object.entries(raw).map(async ([name, promise]) => {
        if (buffers[name]) return;
        const data = await promise;
        if (!data) return;
        try {
          const buffer = await decode(ctx, data.slice(0));
          buffers[name] = LOOPS.includes(name) ? seamless(ctx, buffer) : buffer;
        } catch {
          // un sonido roto no frena el juego
        }
      }),
    );
  }

  get alive() {
    return this.ctx?.state === 'running';
  }

  /** Si algo de afuera frenó el audio, pide seguir. Es inofensivo si ya suena. */
  revive() {
    const { ctx } = this;
    if (ctx && !this.paused && !document.hidden && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {});
  }

  /** En cada toque: reanuda el audio, o lo rehace si el reloj del iPhone quedó congelado. */
  touch() {
    const { ctx } = this;
    if (!ctx || this.paused) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const now = performance.now();
    if (now - this.checked.at < 700) return;
    const stuck = ctx.currentTime === this.checked.clock;
    this.checked = { clock: ctx.currentTime, at: now };
    if (!stuck) return;
    ctx.close().catch(() => {});
    this.#open();
  }

  play(name, { volume = 1, rate = 1, pan = 0, echo = 0.5, low = 0, delay = 0 } = {}) {
    if (!this.alive) return;
    const n = FILES[name];
    const buffer = buffers[n ? `${name}${1 + Math.floor(Math.random() * n)}` : name];
    if (!buffer) return this.#synth(name, volume);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    this.#route(source, { volume, pan, echo, low });
    source.start(this.ctx.currentTime + delay);
  }

  #route(source, { volume, pan, echo, low }) {
    const { ctx } = this;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    let node = source;
    let filter = null;
    if (low) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = low;
      node = node.connect(filter);
    }
    let panner = null;
    if (ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      node = node.connect(panner);
    }
    node.connect(gain);
    gain.connect(this.master);
    const send = ctx.createGain();
    send.gain.value = echo;
    gain.connect(send).connect(this.room);
    return { gain, filter, panner };
  }

  // Por si algún archivo no bajó: algo parecido, sintetizado.
  #synth(name, volume) {
    const [from, to, length, noise] = { step: [180, 60, 0.12, 1], flop: [260, 80, 0.14, 1], drip: [900, 1700, 0.09, 0], slip: [700, 1900, 0.16, 0], squish: [500, 900, 0.07, 1], thud: [220, 70, 0.14, 1], gulp: [420, 80, 0.5, 0], hug: [110, 45, 0.35, 1], splash: [500, 150, 0.3, 1] }[name] ?? [];
    if (!from) return;
    const { ctx } = this;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28 * volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    g.connect(this.master);
    g.connect(this.room);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    o.connect(g);
    o.start(t);
    o.stop(t + length);
    if (!noise) return;
    const s = ctx.createBufferSource();
    s.buffer = this.music.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = from * 6;
    s.connect(f).connect(g);
    s.start(t, Math.random() * 0.5, length);
  }

  /** Dice una frase de Cacho por el mismo grafo que el resto. Baja la música y después la vuelve a subir. */
  async say(text, { volume = 1, echo = 0.35, low = 0, pan = 0 } = {}) {
    this.hush();
    const { ctx } = this;
    if (!this.voiceOn || !ctx) return;
    const turn = (this.turn = {});
    const asked = performance.now();
    const data = await loadVoice(text);
    if (!data) return;
    if (!this.alive) await Promise.race([ctx.resume().catch(() => {}), new Promise((done) => setTimeout(done, 800))]);
    let buffer;
    try {
      buffer = await decode(ctx, data.slice(0));
    } catch {
      return; // queda la burbuja
    }
    if (this.turn !== turn || this.ctx !== ctx || this.paused || !this.alive || performance.now() - asked > 1800) return; // ya pasó el momento
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const { gain } = this.#route(source, { volume, pan, echo, low });
    const t = ctx.currentTime;
    const end = t + buffer.duration;
    this.voice = { source, gain, end };
    // Todo queda agendado en el reloj del audio: la música vuelve aunque la página se trabe.
    this.duck.gain.setTargetAtTime(0.24, t, 0.05);
    this.duck.gain.setTargetAtTime(1, end - 0.05, 0.25);
    source.start(t + 0.03);
  }

  get talking() {
    return Boolean(this.voice && this.ctx && this.ctx.currentTime < this.voice.end);
  }

  /** Corta lo que esté diciendo. */
  hush() {
    this.turn = null;
    const { ctx, voice } = this;
    if (!ctx || !voice) return;
    this.voice = null;
    const t = ctx.currentTime;
    if (t >= voice.end) return;
    voice.gain.gain.setTargetAtTime(0, t, 0.02);
    voice.source.stop(t + 0.1);
    this.duck.gain.cancelScheduledValues(t);
    this.duck.gain.setTargetAtTime(1, t, 0.15);
  }

  /** Chasquido de toalla: zumbido que sube y un golpe seco con eco. */
  crack(delay, volume) {
    if (!this.alive) return;
    const { ctx } = this;
    const at = ctx.currentTime + delay;
    const hiss = (t, length, type, from, to, peak, attack) => {
      const s = ctx.createBufferSource();
      s.buffer = this.music.noise;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.Q.value = type === 'bandpass' ? 1.6 : 0.5;
      f.frequency.setValueAtTime(from, t);
      f.frequency.exponentialRampToValueAtTime(to, t + length);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak * volume, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0005, t + length);
      s.connect(f).connect(g).connect(this.master);
      g.connect(this.room);
      s.start(t, Math.random() * 0.4, length);
    };
    for (const before of [0.92, 0.56]) if (delay > before) hiss(at - before, 0.3, 'bandpass', 380, 760, 0.22, 0.15); // vueltas en el aire
    hiss(Math.max(ctx.currentTime, at - 0.2), 0.2, 'bandpass', 600, 3600, 0.5, 0.17);
    hiss(at, 0.075, 'highpass', 2200, 900, 1.5, 0.0015);
    hiss(at, 0.05, 'bandpass', 900, 260, 1.1, 0.001);
  }

  /** Sonido continuo cuyo volumen se ajusta en cada cuadro. */
  loop(name, volume, { rate = 1, low = 0, pan = 0, echo = 0.4 } = {}) {
    if (!this.alive) return;
    let l = this.loops[name];
    if (!l) {
      if (volume < 0.01 || !buffers[name]) return;
      const source = this.ctx.createBufferSource();
      source.buffer = buffers[name];
      source.loop = true;
      l = this.loops[name] = { source, ...this.#route(source, { volume: 0.0001, pan, echo, low: low || 18000 }) };
      source.start();
    }
    const t = this.ctx.currentTime;
    l.gain.gain.setTargetAtTime(volume, t, 0.12);
    l.filter.frequency.setTargetAtTime(low || 18000, t, 0.12);
    l.panner?.pan.setTargetAtTime(pan, t, 0.12);
    l.source.playbackRate.setTargetAtTime(rate, t, 0.12);
  }

  quiet() {
    for (const name of Object.keys(this.loops)) this.loop(name, 0);
  }

  pause() {
    this.paused = true;
    this.hush();
    this.ctx?.suspend().catch(() => {});
  }

  resume() {
    this.paused = false;
    this.ctx?.resume().catch(() => {});
    if (this.ctx) this.checked = { clock: -1, at: performance.now() };
  }

  close() {
    const { ctx } = this;
    if (!ctx) return;
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    setTimeout(() => ctx.close().catch(() => {}), 900);
    this.ctx = null;
  }
}
