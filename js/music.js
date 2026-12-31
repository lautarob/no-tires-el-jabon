// Música original generada al vuelo: un ostinato grave de persecución que aprieta cuando
// Cacho se acerca, y un himno de diva house. Comparten tonalidad (re menor) para poder mezclarse.
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const AHEAD = 0.18; // segundos que se programan por adelantado

// Himno: acordes de gospel house en re menor, un compás cada uno.
const CHORDS = [
  { root: 38, notes: [62, 65, 69, 72, 76] },
  { root: 43, notes: [59, 65, 69, 71, 74] },
  { root: 36, notes: [60, 64, 67, 71, 74] },
  { root: 41, notes: [57, 64, 65, 69, 72] },
  { root: 34, notes: [58, 62, 65, 69, 74] },
  { root: 43, notes: [58, 62, 65, 67, 74] },
  { root: 45, notes: [57, 62, 64, 69, 74] },
  { root: 45, notes: [57, 61, 64, 67, 73] },
];
// Frase propia de cuerdas, en semicorcheas dentro de dos compases: [paso, nota, duración].
const STRINGS = [
  [[0, 81, 3], [4, 77, 2], [7, 79, 5], [14, 76, 2], [16, 74, 6], [24, 77, 2], [27, 76, 5]],
  [[0, 74, 3], [4, 77, 2], [7, 82, 5], [14, 81, 2], [16, 79, 4], [21, 81, 3], [25, 85, 7]],
];
const STAB = [0, 3, 6, 10, 13]; // golpes de piano
// Partes del tema, en compases. La "caída" tiene de todo y mucho brillo.
const FORM = [['groove', 4], ['strings', 4], ['break', 4], ['drop', 8]];
const FORM_BARS = 20;
const partAt = (bar) => {
  let b = bar % FORM_BARS;
  for (const [name, length] of FORM) {
    if (b < length) return { name, bar: b, left: length - b };
    b -= length;
  }
};
// Voces sintetizadas: formantes [tiempo relativo, F1, F2, F3].
const VOWELS = {
  yeah: [[0, 290, 2250, 2950], [0.22, 560, 1850, 2550], [1, 760, 1250, 2500]],
  work: [[0, 300, 650, 2300], [0.3, 500, 1340, 1720], [1, 470, 1380, 1750]],
  ooh: [[0, 330, 900, 2300], [1, 340, 860, 2350]],
  aah: [[0, 420, 950, 2500], [0.25, 820, 1220, 2750], [1, 780, 1180, 2700]],
};

export class Music {
  constructor(ctx, out, mode = 'both') {
    this.ctx = ctx;
    this.mode = mode;
    this.threat = 0;
    this.step = 0;
    this.next = ctx.currentTime + 0.1;
    this.out = ctx.createDynamicsCompressor();
    this.out.threshold.value = -16;
    this.out.ratio.value = 5;
    this.volume = ctx.createGain();
    this.out.connect(this.volume).connect(out);
    this.chase = ctx.createGain();
    this.disco = ctx.createGain();
    this.chase.connect(this.out);
    this.disco.connect(this.out);
    // Arco: varias sierras apenas desafinadas pasan por este filtro.
    this.bow = ctx.createBiquadFilter();
    this.bow.type = 'lowpass';
    this.bow.Q.value = 1.4;
    this.bow.frequency.value = 500;
    this.bow.connect(this.chase);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    this.noise.getChannelData(0).forEach((_, i, a) => (a[i] = Math.random() * 2 - 1));
    this.#shine();
    this.#tremolo();
    this.setMode(mode);
  }

  setMode(mode) {
    this.mode = mode;
    this.#levels(0.1);
  }

  #levels(time = 0.35) {
    const t = this.ctx.currentTime;
    const k = this.threat;
    const chase = this.mode === 'disco' || this.mode === 'off' ? 0 : this.mode === 'chase' ? 0.42 + k * 0.6 : k < 0.12 ? 0.12 : 0.2 + k * 0.8;
    const disco = this.mode === 'chase' || this.mode === 'off' ? 0 : this.mode === 'disco' ? 0.62 : 0.6 - k * 0.38;
    this.chase.gain.setTargetAtTime(chase, t, time);
    this.disco.gain.setTargetAtTime(disco, t, time);
    this.bow.frequency.setTargetAtTime(380 + k * 1500, t, time);
    this.shiver.gain.setTargetAtTime(Math.max(0, k - 0.5) * 0.16, t, time);
  }

  // Violines nerviosos: dos notas a un semitono, temblando.
  #tremolo() {
    const { ctx } = this;
    this.shiver = ctx.createGain();
    this.shiver.gain.value = 0;
    const shake = ctx.createGain();
    shake.gain.value = 0.55;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 13;
    const depth = ctx.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth).connect(shake.gain);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2300;
    filter.Q.value = 0.7;
    this.drones = [81, 82, 88].map((n, i) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midi(n);
      o.detune.value = i * 7 - 6;
      o.connect(shake);
      o.start();
      return o;
    });
    shake.connect(filter).connect(this.shiver).connect(this.chase);
    lfo.start();
    this.drones.push(lfo);
  }

  #env(t, peak, attack, length, to) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + length);
    g.connect(to);
    return g;
  }

  #osc(t, freq, length, peak, type, to, { end, detune = 0, attack = 0.005 } = {}) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.detune.value = detune;
    o.frequency.setValueAtTime(freq, t);
    if (end) o.frequency.exponentialRampToValueAtTime(end, t + length * 0.6);
    o.connect(this.#env(t, peak, attack, length, to));
    o.start(t);
    o.stop(t + length + 0.02);
  }

  #hiss(t, length, peak, type, freq, to) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    s.connect(f).connect(this.#env(t, peak, 0.002, length, to));
    s.start(t, Math.random() * 0.5, length + 0.02);
  }

  #bass(t, note, length, peak) {
    for (const d of [-9, 0, 8]) this.#osc(t, midi(note), length, peak * 0.36, 'sawtooth', this.bow, { detune: d, attack: 0.022 });
    this.#osc(t, midi(note), length, peak * 0.5, 'triangle', this.chase, { attack: 0.012 });
    this.#hiss(t, 0.035, peak * 0.12, 'bandpass', 1100, this.chase); // roce del arco
  }

  #drum(t, peak) {
    this.#osc(t, 95, 0.5, peak, 'sine', this.chase, { end: 44 });
    this.#hiss(t, 0.09, peak * 0.3, 'lowpass', 420, this.chase);
  }

  // Dos notas graves, re y fa, agrupadas 3 + 3 + 2. Más cerca, más notas y más golpes.
  #chaseStep(t, s, sixteenth) {
    const k = this.threat;
    const i = s % 16;
    const every = k < 0.3 ? 4 : k < 0.62 ? 2 : 1;
    if (i % every === 0) {
      const slot = Math.floor(i / every) % 8;
      const high = slot === 3 || slot === 6;
      const accent = slot === 0 || high;
      const lift = k > 0.8 && s % 64 >= 32 ? 1 : 0;
      this.#bass(t, (high ? 41 : 38) + lift, Math.min(0.42, sixteenth * every * 0.92), (accent ? 0.85 : 0.5) * (0.7 + k * 0.3));
    }
    if (k > 0.35 && (i === 0 || (k > 0.6 && (i === 6 || i === 12)))) this.#drum(t, 0.7 + k * 0.3);
    if (k > 0.75 && i % 4 === 2) this.#hiss(t, 0.05, 0.16, 'bandpass', 1900, this.chase);
  }

  // Eco largo y brillante para voces, piano y campanitas.
  #shine() {
    const { ctx } = this;
    this.sparkle = ctx.createGain();
    this.sparkle.gain.value = 0.3;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 60 / 122 / 4 * 3;
    const back = ctx.createGain();
    back.gain.value = 0.36;
    const bright = ctx.createBiquadFilter();
    bright.type = 'highpass';
    bright.frequency.value = 700;
    this.sparkle.connect(bright).connect(delay).connect(back).connect(delay);
    delay.connect(this.disco);
  }

  /** Canta una sílaba: sierras con vibrato que pasan por tres formantes. */
  #sing(t, word, notes, length, peak) {
    const { ctx } = this;
    const mixer = ctx.createGain();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.045);
    g.gain.setValueAtTime(peak, t + length * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0005, t + length);
    const vibrato = ctx.createOscillator();
    vibrato.frequency.value = 5.8;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(length > 0.6 ? 34 : 8, t + length * 0.7);
    vibrato.connect(depth);
    vibrato.start(t);
    vibrato.stop(t + length);
    for (const n of notes) {
      for (const d of [-6, 6]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.detune.value = d;
        o.frequency.setValueAtTime(midi(n) * (length > 0.6 ? 0.84 : 0.94), t); // sube a la nota, bien diva
        o.frequency.exponentialRampToValueAtTime(midi(n), t + Math.min(0.14, length * 0.4));
        depth.connect(o.detune);
        o.connect(mixer);
        o.start(t);
        o.stop(t + length + 0.02);
      }
    }
    [[9, 1], [11, 0.75], [12, 0.4]].forEach(([q, level], i) => {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = q;
      VOWELS[word].forEach((v, k) => f.frequency[k ? 'linearRampToValueAtTime' : 'setValueAtTime'](v[i + 1], t + v[0] * length));
      const a = ctx.createGain();
      a.gain.value = level;
      mixer.connect(f).connect(a).connect(g);
    });
    g.connect(this.disco);
    g.connect(this.sparkle);
    if (word === 'work') this.#hiss(t + length + 0.035, 0.05, peak * 0.5, 'bandpass', 1900, this.disco); // la k
  }

  #piano(t, notes, length, peak) {
    for (const n of notes) {
      this.#osc(t, midi(n), length, peak, 'triangle', this.disco, { attack: 0.003 });
      this.#osc(t, midi(n), length * 0.5, peak * 0.32, 'square', this.#soft(this.disco), { attack: 0.003 });
      this.#osc(t, midi(n + 12), length * 0.6, peak * 0.35, 'triangle', this.sparkle, { attack: 0.003 });
    }
  }

  #discoStep(t, s, sixteenth) {
    const out = this.disco;
    const i = s % 16;
    const bar = Math.floor(s / 16);
    const { name, bar: at, left } = partAt(bar);
    const chord = CHORDS[bar % 8];
    const drop = name === 'drop';
    const broken = name === 'break';
    const last = left === 1;
    // Bombo en negras; en el corte se va y vuelve con todo.
    if (i % 4 === 0 && !broken) {
      this.#osc(t, 155, 0.26, 0.95, 'sine', out, { end: 46 });
      this.#hiss(t, 0.012, 0.25, 'highpass', 2500, out);
    }
    if (i % 8 === 4) for (const d of [0, 0.011, 0.023]) this.#hiss(t + d, d === 0.023 ? 0.18 : 0.02, drop ? 0.42 : 0.34, 'bandpass', 1500, out); // palmas
    if (broken && last && i >= 8) this.#hiss(t, 0.07, 0.12 + (i - 8) * 0.035, 'bandpass', 1500 + i * 90, out); // redoble de palmas
    if (!broken) {
      if (i % 4 === 2) this.#hiss(t, 0.17, 0.2, 'highpass', 7200, out);
      else this.#hiss(t, 0.03, 0.06, 'highpass', 9000, out);
      if (drop && i % 2 === 1) this.#hiss(t, 0.04, 0.09, 'highpass', 6000, out); // pandereta
    }
    if (drop && ((at === 0 && i === 0) || (at % 2 === 1 && i === 12))) this.#hiss(t, 1.1, 0.36, 'highpass', 4200, out); // platillazo de pasarela
    // Bajo en octavas
    if (i % 2 === 0 && !broken) {
      const n = chord.root + (i % 4 === 2 ? 12 : 0);
      this.#osc(t, midi(n), sixteenth * 1.7, 0.34, 'sawtooth', this.#soft(out));
      this.#osc(t, midi(n), sixteenth * 1.8, 0.3, 'triangle', out);
    }
    if (STAB.includes(i)) this.#piano(t, chord.notes, broken ? 0.55 : 0.32, broken ? 0.13 : 0.1);
    // Cuerdas de baile
    if (name === 'strings' || drop) {
      for (const [step, n, len] of STRINGS[Math.floor(bar / 2) % 2]) {
        if (step !== s % 32) continue;
        for (const d of [-8, 7]) this.#osc(t, midi(n), len * sixteenth, 0.05, 'sawtooth', out, { detune: d, attack: 0.04 });
        if (drop) this.#osc(t, midi(n + 12), len * sixteenth, 0.035, 'sawtooth', this.sparkle, { attack: 0.04 });
      }
    }
    // Lluvia de brillos
    if (drop) this.#osc(t, midi(chord.notes[(i * 3) % 5] + 24), 0.14, 0.035, 'triangle', this.sparkle);
    if (last && i >= 8) this.#osc(t, midi(86 + (i - 8) * 2), 0.3, 0.05, 'triangle', this.sparkle);
    // Subida de ruido antes de la caída
    if (broken && at === 2 && i === 0) this.#riser(t, sixteenth * 32);
    // Voces
    if (broken && i === 0 && at % 2 === 0) this.#sing(t, at ? 'aah' : 'ooh', chord.notes.slice(1, 4).map((n) => n + 12), sixteenth * 22, 0.16);
    if (drop && at % 2 === 0 && (i === 4 || i === 12)) this.#sing(t, 'work', [57], sixteenth * 1.6, 0.55);
    if (drop && at % 4 === 3 && i === 8) this.#sing(t, 'yeah', [74, 77], sixteenth * 7, 0.26);
    if (!drop && !broken && at === 3 && i === 8) this.#sing(t, 'yeah', [69], sixteenth * 5, 0.32);
  }

  #riser(t, length) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(500, t);
    f.frequency.exponentialRampToValueAtTime(9000, t + length);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + length);
    s.connect(f).connect(g).connect(this.disco);
    s.start(t);
    s.stop(t + length);
  }

  #soft(out) {
    if (!this.lp) {
      this.lp = this.ctx.createBiquadFilter();
      this.lp.type = 'lowpass';
      this.lp.frequency.value = 1500;
      this.lp.connect(out);
    }
    return this.lp;
  }

  /** Corcheas por minuto según el modo: solo la persecución acelera; con disco, el pulso queda fijo. */
  get bpm() {
    return this.mode === 'chase' ? 92 + this.threat * 78 : 122;
  }

  /** threat: 0 lejos, 1 encima. Hay que llamarla en cada cuadro. */
  update(threat) {
    const { ctx } = this;
    if (Math.abs(threat - this.threat) > 0.01) {
      this.threat = threat;
      this.#levels();
    }
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.05; // la pestaña estuvo dormida
    while (this.next < ctx.currentTime + AHEAD) {
      const sixteenth = 60 / this.bpm / 4;
      if (this.mode !== 'disco' && this.mode !== 'off') this.#chaseStep(this.next, this.step, sixteenth);
      if (this.mode !== 'chase' && this.mode !== 'off') this.#discoStep(this.next, this.step, sixteenth);
      this.step++;
      this.next += sixteenth;
    }
  }

  /** Golpe de orquesta para la mirada hacia atrás. */
  sting() {
    if (this.mode === 'off') return;
    const t = this.ctx.currentTime + 0.02;
    for (const n of [38, 44, 50, 56, 63]) for (const d of [-7, 7]) this.#osc(t, midi(n), 1.1, 0.13, 'sawtooth', this.out, { detune: d, attack: 0.012 });
    this.#osc(t, 90, 0.8, 0.9, 'sine', this.out, { end: 38 });
  }

  end(win) {
    if (this.mode === 'off') return;
    const t = this.ctx.currentTime + 0.05;
    this.chase.gain.setTargetAtTime(0, t, 0.08);
    this.disco.gain.setTargetAtTime(0, t, 0.08);
    const notes = win ? [[0, 62], [0.12, 66], [0.24, 69], [0.36, 74], [0.36, 78], [0.36, 50]] : [[0, 53], [0.28, 52], [0.56, 51], [0.84, 38], [0.84, 44]];
    for (const [d, n] of notes) for (const e of [-6, 6]) this.#osc(t + d, midi(n), win ? 1.3 : 0.9, 0.14, 'sawtooth', this.#soft(this.out), { detune: e, attack: 0.02 });
  }

  stop() {
    this.volume.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    for (const o of this.drones) o.stop(this.ctx.currentTime + 0.6);
    setTimeout(() => this.volume.disconnect(), 900);
  }
}
