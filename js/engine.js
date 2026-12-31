// Reglas del juego: atajadas, resbalones, el jabón en el piso y la persecución.
// No dibuja ni suena. Los lados son -1 (izquierda) y 1 (derecha).
export const PERFECT = 0.065;
export const GOOD = 0.14;

export const LIVES = 3;
export const KICK = 0.6; // segundos que pierde el jabón al patearlo
export const DRAIN_TIME = 0.9;
export const TUNING = {
  start: 0.25,
  slip: 0.16,
  floorPerSecond: 0.06,
  pressurePerSecond: 0.001,
  perfect: -0.05,
  good: -0.03,
  near: 0.7,
  far: 0.55,
};
const WALK = 3; // metros por segundo
const CRAWL = 0.8;
const MAX_FLIGHT = 0.9;

export const floorTime = (period) => Math.max(2.2, period * 4);
export const recoverTime = (period) => Math.max(0.7, period * 1.2);

function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export class Engine {
  constructor(chart, { practice = false, adaptive = false, onEvent = () => {} } = {}) {
    this.notes = chart.notes.map((n) => ({ time: n.time, side: n.side, state: 'pending' }));
    this.end = chart.end;
    this.period = chart.period || 0.5;
    this.practice = practice;
    this.adaptive = adaptive;
    this.onEvent = onEvent;
    this.random = seeded(chart.seed ?? this.notes.length * 31 + 7);
    this.shift = 0; // corrección fina aprendida de los toques (música de otra app)
    this.time = null;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.counts = { perfect: 0, good: 0, slips: 0, grabs: 0, drained: 0 };
    this.lives = LIVES;
    this.closeness = TUNING.start;
    this.near = false;
    this.metres = 0;
    this.over = null;
    this.phase = 'play'; // play | floor | drain
    this.hand = this.notes.length ? -this.notes[0].side : -1;
    this.heldSince = -Infinity;
    this.resumeAt = -Infinity;
    this.floor = null; // { side, deadline, duration }
    this.drainedAt = 0;
    this.cursor = 0;
  }

  get multiplier() {
    return Math.min(4, 1 + Math.floor(this.combo / 10));
  }

  get accuracy() {
    const { perfect, good, slips } = this.counts;
    const total = perfect + good + slips;
    return total ? (perfect + good * 0.6) / total : 0;
  }

  get speed() {
    if (this.over) return 0;
    return this.phase === 'play' ? WALK + Math.min(this.combo, 50) * 0.02 : CRAWL;
  }

  noteTime(note) {
    return note.time + this.shift;
  }

  /** La próxima nota que se puede atajar, o null si el jabón no está en juego. */
  get nextNote() {
    if (this.over || this.phase !== 'play') return null;
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.state === 'pending' && this.noteTime(n) >= this.resumeAt) return { side: n.side, time: this.noteTime(n) };
    }
    return null;
  }

  get untilNext() {
    const next = this.nextNote;
    return next ? next.time - (this.time ?? 0) : null;
  }

  press(side, time) {
    this.update(time);
    if (this.over) return;
    if (this.phase === 'floor') return this.#reach(side, time);
    if (this.phase !== 'play') return;
    let best = null;
    let wrong = null;
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i];
      const d = this.noteTime(n) - time;
      if (d > GOOD) break;
      if (n.state !== 'pending' || d < -GOOD || this.noteTime(n) < this.resumeAt) continue;
      if (n.side !== side) wrong ??= n;
      else if (!best || Math.abs(d) < Math.abs(this.noteTime(best) - time)) best = n;
    }
    if (best) return this.#catch(best, time);
    if (wrong) {
      wrong.state = 'missed';
      this.#slip(time);
    }
  }

  #catch(note, time) {
    const error = time - this.noteTime(note);
    const kind = Math.abs(error) <= PERFECT ? 'perfect' : 'good';
    if (this.adaptive) this.shift = clamp(this.shift + error * 0.12, -0.35, 0.35);
    note.state = 'hit';
    this.hand = note.side;
    this.heldSince = time;
    this.counts[kind]++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.score += (kind === 'perfect' ? 100 : 60) * this.multiplier;
    this.onEvent({ type: 'judge', kind, side: note.side });
    if (this.combo % 10 === 0) this.onEvent({ type: 'combo', n: this.combo });
    this.#chase(TUNING[kind]);
  }

  #slip(time) {
    const side = this.random() < 0.5 ? -1 : 1;
    const duration = floorTime(this.period);
    this.phase = 'floor';
    this.floor = { side, duration, deadline: time + duration };
    this.combo = 0;
    this.counts.slips++;
    this.onEvent({ type: 'slip', side });
    this.#chase(TUNING.slip);
  }

  #reach(side, time) {
    const { floor } = this;
    if (side === floor.side) {
      this.phase = 'play';
      this.hand = side;
      this.heldSince = time;
      this.resumeAt = time + recoverTime(this.period);
      this.floor = null;
      this.counts.grabs++;
      this.onEvent({ type: 'grab', side });
      return;
    }
    floor.deadline -= KICK;
    floor.side = -floor.side;
    this.onEvent({ type: 'kick', side: floor.side });
    if (time >= floor.deadline) this.#drain(time);
  }

  #drain(time) {
    this.phase = 'drain';
    this.floor = null;
    this.drainedAt = time;
    this.resumeAt = time + DRAIN_TIME + recoverTime(this.period);
    this.counts.drained++;
    if (!this.practice) this.lives--;
    this.onEvent({ type: 'drain', left: this.lives });
    if (this.lives <= 0) this.#finish('drain');
  }

  #chase(delta) {
    if (this.over) return;
    // Entrenando, Cacho se acerca pero nunca llega.
    this.closeness = clamp(this.closeness + delta, 0, this.practice ? 0.95 : 1);
    if (!this.near && this.closeness > TUNING.near) {
      this.near = true;
      this.onEvent({ type: 'near' });
    } else if (this.near && this.closeness < TUNING.far) {
      this.near = false;
      this.onEvent({ type: 'far' });
    }
    if (this.closeness >= 1 - 1e-9) this.#finish('caught');
  }

  #finish(reason) {
    if (this.over) return;
    this.over = reason;
    this.onEvent({ type: 'over', reason });
  }

  update(time) {
    if (this.over) return;
    const dt = this.time === null ? 0 : Math.max(0, time - this.time);
    this.time = this.time === null ? time : Math.max(this.time, time);
    this.metres += this.speed * dt;
    const onFloor = this.phase === 'floor' ? TUNING.floorPerSecond : 0;
    this.#chase((TUNING.pressurePerSecond + onFloor) * dt);
    if (this.over) return;
    if (this.phase === 'floor' && time >= this.floor.deadline) this.#drain(time);
    if (this.over) return;
    if (this.phase === 'drain' && time >= this.drainedAt + DRAIN_TIME) {
      this.phase = 'play';
      this.heldSince = time;
      const next = this.nextNote;
      if (next) this.hand = -next.side;
    }
    while (this.cursor < this.notes.length && !this.over) {
      const n = this.notes[this.cursor];
      if (n.state === 'pending') {
        const t = this.noteTime(n);
        const playing = this.phase === 'play';
        if (t < this.resumeAt || (!playing && t <= time)) n.state = 'skipped';
        else if (playing && time - t > GOOD) {
          n.state = 'missed';
          this.#slip(time);
        } else break;
      }
      this.cursor++;
    }
    if (time > this.end + this.shift + 1.2) this.#finish('win');
  }

  /** Dónde está el jabón, para dibujarlo. */
  soapPose(time) {
    if (this.phase === 'floor') {
      const { side, deadline, duration } = this.floor;
      return { mode: 'floor', side, t: clamp(1 - (deadline - time) / duration, 0, 1) };
    }
    if (this.phase === 'drain') return { mode: 'drain', t: clamp((time - this.drainedAt) / DRAIN_TIME, 0, 1) };
    const next = this.nextNote;
    if (!next) return { mode: 'held', side: this.hand };
    // El jabón descansa en la mano y sale recién al final del hueco entre notas.
    const gap = Math.max(0, next.time - this.heldSince);
    const flight = Math.max(0.05, Math.min(MAX_FLIGHT, gap * 0.75));
    const start = next.time - flight;
    if (time < start) return { mode: 'held', side: this.hand };
    return { mode: 'air', from: this.hand, to: next.side, t: clamp((time - start) / flight, 0, 1) };
  }
}

export function grade(accuracy) {
  if (accuracy >= 0.95) return 'S';
  if (accuracy >= 0.85) return 'A';
  if (accuracy >= 0.7) return 'B';
  if (accuracy >= 0.5) return 'C';
  return 'D';
}
