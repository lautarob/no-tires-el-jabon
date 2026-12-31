// Convierte los beats de una canción en tiros de jabón: { time, side }.
import { median } from './beat.js';

export const MIN_GAP = 0.28;

export const DIFFICULTIES = {
  facil: { label: 'Fácil', every: 2, rest: 0, offbeat: 0, same: 0 },
  normal: { label: 'Normal', every: 1, rest: 0.14, offbeat: 0, same: 0.08 },
  dificil: { label: 'Difícil', every: 1, rest: 0.05, offbeat: 0.35, same: 0.22 },
};

function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Con el audio disponible, el compás arranca en el tiempo con ataques más fuertes.
function findDownbeat(beats, strengthAt) {
  if (!strengthAt) return 0;
  const sums = [0, 0, 0, 0];
  beats.forEach((b, i) => (sums[i % 4] += strengthAt(b)));
  return sums.indexOf(Math.max(...sums));
}

export function buildChart(allBeats, { difficulty = 'normal', strengthAt = null, from = 0, to = Infinity, seed = 7 } = {}) {
  const cfg = DIFFICULTIES[difficulty];
  let beats = allBeats.filter((b) => b >= from && b <= to);
  if (beats.length < 4) return { notes: [], end: from, period: 0.5, seed };
  const period = median(beats.slice(1).map((b, i) => b - beats[i]));
  // En temas muy rápidos se saltea de a dos para que las manos lleguen.
  const fit = Math.max(1, 2 ** Math.ceil(Math.log2(MIN_GAP / period)));
  const step = fit * cfg.every;
  beats = beats.slice(findDownbeat(beats, strengthAt));
  const random = seeded(seed);
  const notes = [];
  let side = random() < 0.5 ? -1 : 1;
  let run = 0;
  let rested = true;
  const add = (time) => {
    const last = notes.at(-1);
    if (last && time - last.time < MIN_GAP) return;
    const same = last && run < 1 && random() < cfg.same;
    run = same ? run + 1 : 0;
    if (last && !same) side = -side;
    notes.push({ time, side });
  };
  for (let i = 0; i < beats.length; i += step) {
    // Los silencios van en la segunda mitad del compás y nunca dos seguidos.
    const rest = !rested && (i / step) % 4 >= 2 && random() < cfg.rest * 2;
    rested = rest;
    if (!rest) add(beats[i]);
    const next = beats[i + 1];
    if (step === 1 && next && cfg.offbeat && !rest) {
      const half = (beats[i] + next) / 2;
      const accent = strengthAt ? strengthAt(half) > 1.2 : (i / step) % 4 === 1 || (i / step) % 4 === 3;
      if (accent && half - beats[i] >= MIN_GAP && next - half >= MIN_GAP && random() < cfg.offbeat * 1.4) add(half);
    }
  }
  return { notes, end: notes.at(-1)?.time ?? from, period, seed };
}
