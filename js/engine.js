// Reglas del juego, sin dibujo ni sonido. El jabón resbala sobre las manos y hay que
// mover las manos para que no se caiga. Posiciones laterales entre -1 y 1.
export const EDGE = 0.75; // medio ancho de las dos palmas juntas
export const LIVES = 3;
export const START_GAP = 10;
const MAX_GAP = 12;
const STEP = 1 / 120;
const TIMES = { count: 2.4, fall: 0.5, look: 2.3, lift: 0.5, drain: 1.1, hug: 4.6 };

export const LEVELS = {
  //        metros  empujón por paso  inestabilidad  segundos entre saltos   se acerca  corre cuando se cae  tiempo para juntarlo
  facil: { goal: 120, shove: 0.3, slope: 1.7, bumps: [6, 8.5], creep: 0.03, rush: 0.62, pick: 4.5 },
  normal: { goal: 170, shove: 0.38, slope: 2.2, bumps: [4.4, 6.8], creep: 0.05, rush: 0.8, pick: 3.6 },
  dificil: { goal: 230, shove: 0.48, slope: 2.8, bumps: [3.2, 5.2], creep: 0.08, rush: 0.95, pick: 3 },
};

export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class Engine {
  constructor(level = 'normal', { practice = false, seed = Date.now(), onEvent = () => {} } = {}) {
    this.rules = LEVELS[level];
    this.practice = practice;
    this.random = seeded(seed);
    this.onEvent = onEvent;
    this.mode = 'count';
    this.since = 0; // segundos en el modo actual
    this.time = 0;
    this.rest = 0;
    this.hand = 0;
    this.target = 0;
    this.soap = 0;
    this.velocity = 0;
    this.metres = 0;
    this.gap = START_GAP;
    this.near = false;
    this.lives = LIVES;
    this.score = 0;
    this.streak = 0; // segundos sin que se caiga
    this.combo = 0; // atajadas seguidas
    this.maxCombo = 0;
    this.counts = { catches: 0, perfect: 0, slips: 0, grabs: 0, drained: 0 };
    this.stride = 0;
    this.foot = 1;
    this.over = null;
    this.#plan();
  }

  get multiplier() {
    return Math.min(4, 1 + Math.floor(this.combo / 3));
  }

  /** Metros por segundo. Solo se avanza con el jabón en la mano o en el aire. */
  get speed() {
    if (this.mode === 'carry' || this.mode === 'air') return 2.5 + Math.min(0.7, this.time * 0.01);
    return this.mode === 'fall' ? 1.2 * (1 - this.since / TIMES.fall) : 0;
  }

  /** 0 = lejos, 1 = te alcanzó. */
  get closeness() {
    return clamp(1 - this.gap / START_GAP, 0, 1);
  }

  /** Avance del modo actual, de 0 a 1. */
  get progress() {
    const length = this.mode === 'pick' ? this.rules.pick : this.mode === 'air' ? this.flight : TIMES[this.mode];
    return length ? clamp(this.since / length, 0, 1) : 0;
  }

  /** Mueve las manos a un punto entre -1 y 1. */
  move(x) {
    this.target = clamp(x, -1, 1);
  }

  /** El jugador tocó el piso: acierta si tocó sobre el jabón. */
  reach(hit) {
    if (this.mode !== 'pick') return;
    if (!hit) {
      this.since += 0.35;
      return this.onEvent({ type: 'kick' });
    }
    this.counts.grabs++;
    this.#enter('lift');
    this.onEvent({ type: 'grab' });
  }

  update(dt) {
    this.rest = Math.min(0.25, this.rest + dt);
    while (this.rest >= STEP && !this.over) {
      this.rest -= STEP;
      this.#tick(STEP);
    }
  }

  #enter(mode) {
    this.mode = mode;
    this.since = 0;
  }

  // El próximo salto: espuma en el piso o alguien que te lleva puesto. Se ve venir.
  #plan() {
    const [a, b] = this.rules.bumps;
    const hurry = 1 - Math.min(0.3, this.metres / this.rules.goal / 3);
    this.bump = { in: (a + (b - a) * this.random()) * hurry, kind: this.random() < 0.5 ? 'foam' : 'man', side: this.random() < 0.5 ? -1 : 1 };
  }

  #settle() {
    this.#enter('carry');
    this.soap = this.hand;
    this.velocity = 0;
    if (this.bump.in < 1.6) this.#plan();
  }

  #tick(dt) {
    this.time += dt;
    this.since += dt;
    const running = this.mode === 'carry' || this.mode === 'air';
    const before = this.hand;
    this.hand += clamp((this.target - this.hand) * 18 * dt, -7 * dt, 7 * dt);
    const handSpeed = (this.hand - before) / dt;
    if (running) {
      this.metres += this.speed * dt;
      this.streak += dt;
      this.score += this.speed * dt * 10 * this.multiplier;
      this.stride += this.speed * dt;
      this.bump.in -= dt;
    }
    this[`_${this.mode}`]?.(dt, handSpeed);
    if (this.over) return;
    this.#chase(dt, running);
    if (running && this.metres >= this.rules.goal) this.#finish('win');
  }

  _count() {
    if (this.since >= TIMES.count) this.#enter('carry');
  }

  _carry(dt, handSpeed) {
    // Cada paso da un empujón: el ritmo lo marca la corrida.
    if (this.stride > 1.15) {
      this.stride = 0;
      this.foot = -this.foot;
      const lean = this.random() < 0.72 ? this.foot : -this.foot;
      this.velocity += lean * this.rules.shove * (0.45 + this.random() * 0.75);
      this.onEvent({ type: 'step', foot: this.foot });
    }
    const r = this.soap - this.hand;
    // La palma ahueca apenas en el centro; cerca del borde el jabón se va solo.
    const pull = this.rules.slope * r * (0.35 + Math.min(1.4, Math.abs(r) * 1.9));
    this.velocity += (pull - 1.5 * (this.velocity - handSpeed * 0.3)) * dt;
    this.soap += this.velocity * dt;
    if (this.bump.in <= 0) return this.#pop();
    if (Math.abs(this.soap - this.hand) > EDGE) this.#slip(Math.sign(this.soap - this.hand));
  }

  #pop() {
    const { kind, side } = this.bump;
    this.from = this.soap;
    const reach = 0.45 + this.random() * 0.55;
    let to = this.hand + side * reach;
    if (Math.abs(to) > 1) to = this.hand - side * reach;
    this.land = clamp(to, -1, 1);
    this.flight = 0.95 + this.random() * 0.25;
    this.#enter('air');
    this.onEvent({ type: 'pop', kind, side });
    this.#plan();
  }

  _air() {
    const t = Math.min(1, this.since / this.flight);
    this.soap = this.from + (this.land - this.from) * t;
    if (this.stride > 1.15) {
      this.stride = 0;
      this.foot = -this.foot;
      this.onEvent({ type: 'step', foot: this.foot });
    }
    if (t < 1) return;
    const miss = this.land - this.hand;
    if (Math.abs(miss) > EDGE * 0.92) return this.#slip(Math.sign(miss));
    const perfect = Math.abs(miss) < 0.24;
    this.velocity = clamp(miss * 0.7, -0.4, 0.4);
    this.counts.catches++;
    if (perfect) this.counts.perfect++;
    this.combo++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.score += (perfect ? 150 : 100) * this.multiplier;
    this.#enter('carry');
    this.onEvent({ type: 'catch', perfect });
    if (this.combo % 5 === 0) this.onEvent({ type: 'combo', n: this.combo });
  }

  #slip(side) {
    this.side = side;
    this.dropAt = this.soap;
    this.counts.slips++;
    this.combo = 0;
    this.streak = 0;
    this.#enter('fall');
    this.onEvent({ type: 'slip', side });
  }

  _fall() {
    if (this.since < TIMES.fall) return;
    this.#enter('look');
    this.onEvent({ type: 'look' });
  }

  _look() {
    if (this.since < TIMES.look) return;
    if (this.gap <= 0 && !this.practice) return this.#hug();
    this.#enter('pick');
    this.onEvent({ type: 'pick' });
  }

  _pick() {
    if (this.since < this.rules.pick) return;
    if (!this.practice) this.lives--;
    this.counts.drained++;
    this.#enter('drain');
    this.onEvent({ type: 'drain', left: this.lives });
  }

  _lift() {
    if (this.since >= TIMES.lift) this.#settle();
  }

  _drain() {
    if (this.since < TIMES.drain) return;
    if (this.lives <= 0) return this.#finish('drain');
    this.#settle(); // sale otro jabón del bolso
  }

  #hug() {
    this.#enter('hug');
    this.onEvent({ type: 'hug' });
  }

  _hug() {
    if (this.since >= TIMES.hug) this.#finish('caught');
  }

  #chase(dt, running) {
    if (this.mode === 'count' || this.mode === 'hug') return;
    const recover = Math.min(0.32, this.streak * 0.03);
    this.gap -= (running ? this.rules.creep - recover : this.rules.rush) * dt;
    this.gap = clamp(this.gap, this.practice ? 1.5 : 0, MAX_GAP);
    if (this.gap <= 0 && !['look', 'fall'].includes(this.mode)) return this.#hug();
    const near = this.near ? this.gap < 5.5 : this.gap < 4;
    if (near !== this.near) {
      this.near = near;
      this.onEvent({ type: near ? 'near' : 'far' });
    }
  }

  #finish(reason) {
    this.over = reason;
    this.score = Math.round(this.score + (reason === 'win' ? 1000 * this.lives : 0));
    this.onEvent({ type: 'over', reason });
  }
}

export function grade({ over, counts }) {
  if (over !== 'win') return counts.slips > 3 ? 'D' : 'C';
  return ['S', 'A', 'B'][Math.min(2, Math.ceil(counts.slips / 2))];
}
