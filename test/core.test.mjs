import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBeats, beatGrid, fitTaps } from '../js/beat.js';
import { buildChart, DIFFICULTIES, MIN_GAP } from '../js/chart.js';
import { DRAIN_TIME, Engine, floorTime, grade, KICK, recoverTime } from '../js/engine.js';
import { CACHO, Commentator, PHRASES, PhraseBag } from '../js/phrases.js';
import { isPlayable } from '../js/search.js';

// ---------- beat ----------
const RATE = 44100;
function drums(bpm, start, seconds) {
  const out = new Float32Array(RATE * seconds);
  const hit = (t, freq, decay, noise, gain) => {
    const s = Math.round(t * RATE);
    for (let i = 0; i < RATE * 0.2 && s + i < out.length; i++) {
      const e = Math.exp(-i / (RATE * decay)) * gain;
      out[s + i] += e * (noise ? Math.random() * 2 - 1 : Math.sin((2 * Math.PI * freq * i) / RATE));
    }
  };
  const p = 60 / bpm;
  for (let k = 0; start + k * p < seconds - 0.3; k++) {
    hit(start + k * p, 60, 0.07, false, 0.9);
    if (k % 2) hit(start + k * p, 0, 0.04, true, 0.4);
    hit(start + (k + 0.5) * p, 0, 0.01, true, 0.15);
  }
  return out;
}

for (const [bpm, start] of [[92, 0.3], [104, 0.71], [128, 0.2], [140, 0.5]]) {
  test(`detecta ${bpm} BPM y ubica los beats`, () => {
    const r = analyzeBeats(drums(bpm, start, 30), RATE);
    assert.ok(Math.abs(r.bpm - bpm) < 1, `bpm ${r.bpm}`);
    const p = 60 / bpm;
    for (const b of r.beats.slice(2, -2)) {
      const x = (b - start) / p;
      assert.ok(Math.abs((x - Math.round(x)) * p) < 0.03);
    }
  });
}

test('silencio y audio corto dan error claro', () => {
  assert.throws(() => analyzeBeats(new Float32Array(RATE * 10), RATE), /ritmo/);
  assert.throws(() => analyzeBeats(new Float32Array(RATE), RATE), /corto/);
});

test('los toques parejos dan tempo y fase', () => {
  const jitter = [0.01, -0.015, 0.02, 0, -0.01, 0.012, -0.02, 0.005];
  const fit = fitTaps(jitter.map((j, i) => 3 + i * 0.5 + j));
  assert.ok(Math.abs(fit.bpm - 120) < 1.5);
  assert.ok(Math.abs(fit.phase - 3) < 0.02);
  assert.equal(fitTaps([1, 2]), null);
});

test('solo se ofrecen canciones que se pueden reproducir', () => {
  const ok = { is_streamable: true, access: { stream: true }, is_stream_gated: false, duration: 200 };
  assert.ok(isPlayable(ok));
  for (const bad of [{ is_streamable: false }, { access: { stream: false } }, { is_stream_gated: true }, { is_unlisted: true }, { duration: 3000 }]) {
    assert.ok(!isPlayable({ ...ok, ...bad }), JSON.stringify(bad));
  }
});

// ---------- chart ----------
for (const difficulty of Object.keys(DIFFICULTIES)) {
  for (const bpm of [70, 104, 128, 174, 230]) {
    test(`patrón ${difficulty} a ${bpm} BPM se puede tocar`, () => {
      const { notes, end, period } = buildChart(beatGrid(0.4, 60 / bpm, 0, 60), { difficulty, to: 58 });
      assert.ok(notes.length > 15);
      assert.ok(end <= 58);
      assert.equal(end, notes.at(-1).time);
      assert.ok(Math.abs(period - 60 / bpm) < 0.001);
      let same = 0;
      for (let i = 1; i < notes.length; i++) {
        assert.ok(notes[i].time - notes[i - 1].time >= MIN_GAP - 1e-9);
        same = notes[i].side === notes[i - 1].side ? same + 1 : 0;
        assert.ok(same < 2, 'tres seguidas de la misma mano');
      }
      assert.ok(notes.every((n) => n.side === 1 || n.side === -1));
      const repeats = notes.filter((n, i) => i && n.side === notes[i - 1].side).length;
      assert.ok(repeats / notes.length < 0.35, 'casi siempre alterna');
    });
  }
}

test('más dificultad da más notas, y la misma semilla el mismo patrón', () => {
  const beats = beatGrid(0, 60 / 104, 0, 120);
  const count = (difficulty) => buildChart(beats, { difficulty }).notes.length;
  assert.ok(count('facil') < count('normal'));
  assert.ok(count('normal') < count('dificil'));
  assert.deepEqual(buildChart(beats, { seed: 3 }), buildChart(beats, { seed: 3 }));
  assert.ok(buildChart(beats, { difficulty: 'facil' }).notes[1].time - buildChart(beats, { difficulty: 'facil' }).notes[0].time > 1.1);
});

// ---------- engine ----------
const chartOf = (times, period = 0.5) => ({ notes: times.map(([time, side]) => ({ time, side })), end: times.at(-1)[0], period });
function make(times, options = {}) {
  const events = [];
  const game = new Engine(chartOf(times), { ...options, onEvent: (e) => events.push(e) });
  return { game, events, types: () => events.map((e) => e.type) };
}
const line = (n, gap = 0.5) => Array.from({ length: n }, (_, i) => [1 + i * gap, i % 2 ? 1 : -1]);

test('perfect, good, puntaje y toques sueltos', () => {
  const { game, events } = make([[1, -1], [2, 1], [3, -1]]);
  game.press(-1, 1.05);
  game.press(1, 1.5);
  game.press(1, 2.12);
  assert.deepEqual(events.filter((e) => e.type === 'judge').map((e) => [e.kind, e.side]), [['perfect', -1], ['good', 1]]);
  assert.deepEqual([game.counts.perfect, game.counts.good, game.counts.slips, game.score], [1, 1, 0, 160]);
  assert.ok(Math.abs(game.accuracy - 0.8) < 1e-9);
});

test('la mano equivocada hace resbalar el jabón', () => {
  const { game, types } = make([[1, -1], [8, 1]]);
  game.press(1, 1);
  assert.deepEqual(types(), ['slip']);
  assert.equal(game.soapPose(1).mode, 'floor');
  assert.equal(game.nextNote, null);
  assert.equal(game.counts.slips, 1);
  assert.ok(Math.abs(game.closeness - 0.41) < 1e-9);
});

test('una nota perdida tira el jabón, con lado repetible según la semilla', () => {
  const side = () => {
    const { game } = make([[1, -1], [9, 1]]);
    game.update(1.13);
    assert.equal(game.phase, 'play');
    game.update(1.15);
    return game.floor.side;
  };
  assert.equal(side(), side());
  const sides = new Set();
  for (let seed = 1; seed < 20; seed++) {
    const g = new Engine({ ...chartOf([[1, -1]]), seed });
    g.update(1.2);
    sides.add(g.floor.side);
  }
  assert.equal(sides.size, 2);
});

test('en el piso: el lado correcto lo junta y las notas cercanas no cuentan', () => {
  const { game, types } = make(line(20));
  game.update(0);
  game.update(1.15);
  const t = 2;
  game.update(t);
  game.press(game.floor.side, t);
  assert.ok(types().includes('grab'));
  assert.equal(game.counts.grabs, 1);
  const resume = t + recoverTime(0.5);
  assert.ok(game.nextNote.time >= resume);
  game.update(resume - 0.01);
  assert.equal(game.counts.slips, 1);
  assert.ok(game.notes.filter((n) => n.time > 1 && n.time < resume).every((n) => n.state === 'skipped'));
});

test('patearlo para el lado equivocado acorta el tiempo y lo cambia de lado', () => {
  const { game, types } = make([[1, -1], [20, 1]]);
  game.update(1.2);
  const { side, deadline } = game.floor;
  const before = game.soapPose(1.3).t;
  game.press(-side, 1.3);
  assert.equal(game.floor.side, -side);
  assert.ok(Math.abs(game.floor.deadline - (deadline - KICK)) < 1e-9);
  assert.ok(game.soapPose(1.3).t > before);
  assert.ok(types().includes('kick'));
});

test('vencido el plazo se va por la rejilla, y con el jabón nuevo se sigue', () => {
  const { game, events } = make(line(60));
  game.update(1.15);
  assert.ok(Math.abs(game.floor.deadline - 1.15 - floorTime(0.5)) < 1e-9);
  const gone = 1.16 + floorTime(0.5);
  game.update(gone);
  assert.deepEqual(events.find((e) => e.type === 'drain'), { type: 'drain', left: 2 });
  assert.equal(game.soapPose(gone + DRAIN_TIME / 2).mode, 'drain');
  game.update(gone + DRAIN_TIME);
  assert.equal(game.phase, 'play');
  assert.ok(game.nextNote.time >= gone + DRAIN_TIME + recoverTime(0.5));
  assert.equal(game.counts.slips, 1);
});

test('sin jabones termina por la rejilla', () => {
  const { game, events } = make([[1, -1], [8, 1], [15, -1], [40, 1]]);
  for (let t = 0; t < 45 && !game.over; t += 1 / 60) {
    game.update(t);
    game.closeness = 0.2;
  }
  assert.equal(game.over, 'drain');
  assert.equal(game.lives, 0);
  assert.equal(game.counts.drained, 3);
  assert.equal(events.filter((e) => e.type === 'over').length, 1);
});

test('si Cacho llega, te alcanzó', () => {
  const { game } = make(line(400));
  for (let t = 0; t < 200 && !game.over; t += 1 / 60) {
    game.update(t);
    if (game.floor) game.press(game.floor.side, t);
  }
  assert.equal(game.over, 'caught');
  assert.equal(game.closeness, 1);
  assert.equal(game.speed, 0);
});

test('el piso acerca a Cacho y atajar lo aleja, con piso en cero', () => {
  const { game } = make([[1, -1], [30, 1]]);
  game.update(1.15);
  const after = game.closeness;
  game.update(2.15);
  assert.ok(game.closeness - after > 0.06 && game.closeness - after < 0.07);
  const g = new Engine(chartOf(line(60)));
  for (const n of g.notes) g.press(n.side, n.time);
  assert.equal(g.closeness, 0);
});

test('near y far avisan con histéresis', () => {
  const { game, types } = make(line(100));
  game.closeness = 0.65;
  game.press(1, 1);
  assert.deepEqual(types().filter((t) => t !== 'slip'), ['near']);
  game.closeness = 0.6;
  game.press(game.floor.side, 1.2);
  assert.ok(!types().includes('far'));
  game.closeness = 0.56;
  const next = game.nextNote;
  game.press(next.side, next.time);
  assert.ok(types().includes('far'));
});

test('combo cada 10, multiplicador hasta 4 y metros', () => {
  const { game, events } = make(line(45));
  game.update(0);
  for (const n of game.notes) game.press(n.side, n.time);
  assert.deepEqual(events.filter((e) => e.type === 'combo').map((e) => e.n), [10, 20, 30, 40]);
  assert.equal(game.multiplier, 4);
  assert.equal(game.maxCombo, 45);
  assert.equal(game.score, 9 * 100 + 10 * 200 + 10 * 300 + 16 * 400);
  assert.ok(game.metres > 3 * 23);
});

test('en el piso se avanza despacio', () => {
  const { game } = make([[1, -1], [30, 1]]);
  game.update(0);
  game.update(1.15);
  const from = game.metres;
  game.update(2.15);
  assert.ok(Math.abs(game.metres - from - 0.8) < 1e-9);
});

test('en práctica solo termina la canción', () => {
  const { game } = make(line(120), { practice: true });
  for (let t = 0; t < 70 && !game.over; t += 1 / 60) game.update(t);
  assert.equal(game.over, 'win');
  assert.equal(game.lives, 3);
  assert.ok(game.counts.drained > 3);
  assert.ok(game.closeness < 1);
});

test('el final de la canción gana', () => {
  const { game, events } = make([[1, -1]]);
  game.press(-1, 1);
  game.update(2.19);
  assert.equal(game.over, null);
  game.update(2.21);
  assert.equal(game.over, 'win');
  assert.deepEqual(events.at(-1), { type: 'over', reason: 'win' });
});

test('el jabón descansa, vuela al final del hueco y marca la próxima', () => {
  const { game } = make([[1, -1], [3, 1], [3.4, 1]]);
  game.update(0);
  assert.deepEqual(game.nextNote, { side: -1, time: 1 });
  assert.equal(game.untilNext, 1);
  assert.deepEqual(game.soapPose(0), { mode: 'held', side: 1 });
  assert.equal(game.soapPose(0.55).mode, 'air');
  game.press(-1, 1);
  // Hueco de 2 s: vuela los últimos 0,9.
  assert.equal(game.soapPose(2.09).mode, 'held');
  const air = game.soapPose(2.55);
  assert.deepEqual([air.mode, air.from, air.to], ['air', -1, 1]);
  assert.ok(Math.abs(air.t - 0.5) < 1e-9);
  game.press(1, 3);
  // Misma mano: sube y vuelve. Hueco de 0,4: vuela 0,3.
  assert.equal(game.soapPose(3.09).mode, 'held');
  assert.deepEqual([game.soapPose(3.25).from, game.soapPose(3.25).to], [1, 1]);
});

test('la corrección adaptativa absorbe un desfasaje constante', () => {
  const g = new Engine(buildChart(beatGrid(0, 0.6, 0, 60)), { adaptive: true });
  for (const n of g.notes) g.press(n.side, n.time + 0.08);
  assert.ok(Math.abs(g.shift - 0.08) < 0.02, `shift ${g.shift}`);
  assert.equal(g.counts.slips, 0);
});

test('notas de letra', () => {
  assert.deepEqual([1, 0.9, 0.75, 0.6, 0.1].map(grade), ['S', 'A', 'B', 'C', 'D']);
});

// ---------- ajuste de la persecución ----------
function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

// Un jugador que ataja `skill` de los tiros (casi siempre perfecto) y junta rápido.
function play(skill, seed, { seconds = 100, bpm = 104, difficulty = 'normal' } = {}) {
  const chart = buildChart(beatGrid(1, 60 / bpm, 0, seconds), { difficulty, seed });
  const game = new Engine(chart);
  const rnd = random(seed * 977 + 13);
  let grabAt = null;
  let note = null;
  let will = false;
  for (let t = 0; !game.over; t += 1 / 60) {
    game.update(t);
    if (game.floor) {
      grabAt ??= t + 0.4 + rnd() * 0.3;
      if (t >= grabAt) game.press(game.floor.side, t);
      continue;
    }
    grabAt = null;
    const next = game.nextNote;
    if (!next) continue;
    if (next.time !== note) {
      note = next.time;
      will = rnd() < skill;
    }
    if (will && t >= next.time) game.press(next.side, next.time + (rnd() < 0.8 ? 0.02 : 0.1));
  }
  return game;
}

const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);
const winRate = (skill, options) => SEEDS.filter((s) => play(skill, s, options).over === 'win').length / SEEDS.length;

test('simulación: quien ataja todo siempre gana', () => {
  for (const difficulty of Object.keys(DIFFICULTIES)) assert.equal(winRate(1, { difficulty, seconds: 200 }), 1);
});

test('simulación: con 90% en normal se termina la canción', () => {
  for (const seconds of [60, 100, 200]) {
    const rate = winRate(0.9, { seconds });
    assert.ok(rate >= 0.9, `${seconds} s: ${rate}`);
  }
});

test('simulación: con 50% te alcanzan o se va el jabón', () => {
  for (const seconds of [60, 100, 200]) {
    const rate = winRate(0.5, { seconds });
    assert.ok(rate <= 0.05, `${seconds} s: ${rate}`);
  }
});

// ---------- frases ----------
const all = Object.values(PHRASES).flat();

test('hay 60 frases o más, distintas y cortas', () => {
  assert.ok(all.length >= 60, `${all.length}`);
  assert.equal(new Set(all).size, all.length);
  for (const p of all) assert.ok(p.length <= 60, `${p.length}: ${p}`);
  for (const kind of ['start', 'near', 'caught', 'perfect', 'combo', 'slip', 'grab', 'drain', 'over', 'win']) assert.ok(PHRASES[kind].length >= 5, kind);
  for (const must of ['Ese jabón es mío, flaco', 'Hoy no te salva ni el Rexona', 'Con ese olor espantás hasta a las cucarachas', 'Dame el jabón que tengo el sobaco en estado de emergencia']) assert.ok(all.includes(must), must);
});

test('ninguna frase toca temas vedados', () => {
  const banned = /agach|c[áa]rcel|pres[oi]diari|\bpresos?\b|penal\b|\bcana\b|sex|\bculo|\bcola\b|nalga|cachete|teta|pito|desnud|en bolas|toque(te)|manose|\bviol|te (mato|reviento|rompo|pego)|trompada|piña|cuchillo|gord[oa]|panz[ón]|pelad[oa]|enan[oa]|negr[oa]|jud[íi]|boliviano|paragua|villero|puto|trolo|mina\b|mierda|forro|boludo|pelotudo/i;
  for (const p of all) assert.ok(!banned.test(p), p);
});

test('las frases no se repiten seguidas y se agotan antes de volver', () => {
  const bag = new PhraseBag({ a: ['1', '2', '3'] });
  const said = Array.from({ length: 300 }, () => bag.next('a'));
  for (let i = 1; i < said.length; i++) assert.notEqual(said[i], said[i - 1]);
  assert.equal(new Set(said.slice(0, 3)).size, 3);
});

test('Cacho firma lo suyo y el relator no se atropella', () => {
  const c = new Commentator(() => 0.99);
  const from = (kind, said) => {
    assert.ok(PHRASES[kind].includes(said?.text), `${kind}: ${said?.text}`);
    assert.equal(said.speaker, CACHO.includes(kind) ? 'cacho' : null);
  };
  from('start', c.say('start'));
  from('perfect', c.react({ type: 'judge', kind: 'perfect' }, 0));
  assert.equal(c.react({ type: 'judge', kind: 'perfect' }, 1), null);
  assert.equal(c.react({ type: 'judge', kind: 'good' }, 20), null);
  from('slip', c.react({ type: 'slip' }, 21));
  from('near', c.react({ type: 'near' }, 21.1));
  from('grab', c.react({ type: 'grab' }, 25));
  from('combo', c.react({ type: 'combo', n: 10 }, 27));
  from('drain', c.react({ type: 'drain' }, 27.1));
  for (const [reason, kind] of [['caught', 'caught'], ['drain', 'over'], ['win', 'win']]) from(kind, c.final(reason));
});
