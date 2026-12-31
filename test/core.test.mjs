import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { EDGE, Engine, grade, LEVELS, LIVES, START_GAP } from '../js/engine.js';
import { CACHO, Commentator, LAUGHS, PHRASES, PhraseBag, TAUNTS, tierAt, voiceFile } from '../js/phrases.js';

// ---------- motor ----------
const DT = 1 / 60;
function make(level = 'normal', options = {}) {
  const events = [];
  const game = new Engine(level, { seed: 7, ...options, onEvent: (e) => events.push(e) });
  const run = (seconds, each = () => {}) => {
    for (let t = 0; t < seconds && !game.over; t += DT) {
      each(game);
      game.update(DT);
    }
  };
  const until = (mode, each) => {
    for (let i = 0; i < 60 * 60 && game.mode !== mode && !game.over; i++) {
      each?.(game);
      game.update(DT);
    }
    assert.equal(game.mode, mode);
  };
  return { game, events, types: () => events.map((e) => e.type), run, until };
}
// Sigue al jabón y corre al lugar donde cae.
const follow = (g) => g.move(g.mode === 'air' ? g.land : g.soap + (g.soap - g.hand) * 0.6);

test('arranca con cuenta regresiva y recién después se avanza', () => {
  const { game, run } = make();
  run(2);
  assert.equal(game.mode, 'count');
  assert.equal(game.metres, 0);
  run(2, follow);
  assert.equal(game.mode, 'carry');
  assert.ok(game.metres > 2);
});

test('si nadie mueve las manos, el jabón se cae solo', () => {
  const { game, until, events } = make();
  until('fall');
  assert.equal(game.counts.slips, 1);
  assert.ok(Math.abs(game.dropAt - game.hand) >= EDGE * 0.9);
  assert.ok([-1, 1].includes(events.find((e) => e.type === 'slip').side));
});

test('siguiendo al jabón se atajan los saltos', () => {
  const { game, run, types } = make('facil');
  run(30, follow);
  assert.ok(game.counts.catches >= 2);
  assert.ok(types().includes('pop') && types().includes('step'));
  assert.equal(game.maxCombo >= 2, true);
  assert.ok(game.score > 500);
});

test('si se cae: mira para atrás, vuelve y hay que juntarlo', () => {
  const { game, until, types, run } = make();
  until('fall');
  until('look');
  until('pick');
  const order = types().filter((t) => ['slip', 'look', 'pick'].includes(t));
  assert.deepEqual(order, ['slip', 'look', 'pick']);
  const metres = game.metres;
  run(0.5);
  assert.equal(game.metres, metres);
  game.reach(true);
  assert.equal(game.mode, 'lift');
  assert.equal(game.counts.grabs, 1);
  until('carry');
  assert.equal(game.lives, LIVES);
  assert.ok(Math.abs(game.soap - game.hand) < 0.05);
});

test('tocar fuera del jabón lo patea y acorta el tiempo', () => {
  const { game, until, types } = make();
  until('pick');
  const before = game.progress;
  game.reach(false);
  assert.ok(game.progress > before);
  assert.equal(game.mode, 'pick');
  assert.equal(types().at(-1), 'kick');
});

test('fuera del piso, tocar no hace nada', () => {
  const { game, types } = make();
  game.reach(true);
  game.reach(false);
  assert.equal(game.mode, 'count');
  assert.deepEqual(types(), []);
});

test('si no lo junta se va por la rejilla, y sin jabones termina', () => {
  const { game, until, events } = make('facil');
  until('drain', (g) => (g.gap = 8));
  assert.equal(game.lives, LIVES - 1);
  assert.deepEqual(events.find((e) => e.type === 'drain'), { type: 'drain', left: LIVES - 1 });
  for (let i = 0; i < 60 * 120 && !game.over; i++) {
    game.gap = 8;
    game.update(DT);
  }
  assert.equal(game.over, 'drain');
  assert.equal(game.lives, 0);
  assert.equal(events.filter((e) => e.type === 'over').length, 1);
});

test('parado Cacho se acerca y corriendo sin caídas se aleja', () => {
  const { game, until, run } = make();
  until('look');
  const from = game.gap;
  run(1);
  assert.ok(from - game.gap > 0.7);
  const other = make('facil');
  other.run(3, follow);
  other.game.gap = 5;
  other.run(12, follow);
  assert.ok(other.game.gap > 5);
});

test('si Cacho llega hay abrazo y después derrota, una sola vez', () => {
  const { game, until, events, types } = make();
  until('pick');
  game.gap = 0.1;
  until('hug');
  assert.equal(game.closeness, 1);
  for (let i = 0; i < 60 * 6; i++) game.update(DT);
  assert.equal(game.over, 'caught');
  assert.equal(types().filter((t) => t === 'hug').length, 1);
  assert.deepEqual(events.at(-1), { type: 'over', reason: 'caught' });
});

test('avisa cuando está cerca, sin parpadear en el límite', () => {
  const { game, run, types } = make();
  run(3, follow);
  const near = () => types().filter((t) => t === 'near' || t === 'far');
  for (const [gap, expected] of [[3.9, ['near']], [4.8, ['near']], [3.9, ['near']], [6, ['near', 'far']]]) {
    game.gap = gap;
    follow(game);
    game.update(DT);
    assert.deepEqual(near(), expected);
  }
});

test('en práctica no se pierde', () => {
  const { game, run } = make('dificil', { practice: true });
  run(120);
  assert.equal(game.over, null);
  assert.equal(game.lives, LIVES);
  assert.ok(game.gap >= 1.5 && game.counts.drained > 5);
});

test('llegar a la meta gana y premia los jabones que quedan', () => {
  const { game, run } = make();
  run(3, follow);
  game.metres = game.rules.goal - 1;
  const { score } = game;
  run(2, follow);
  assert.equal(game.over, 'win');
  assert.ok(game.score >= score + LIVES * 1000);
});

test('la misma semilla da la misma partida, sin importar los cuadros por segundo', () => {
  const play = (dt) => {
    const game = new Engine('normal', { seed: 11 });
    for (let t = 0; t < 7.5; t += dt) game.update(dt);
    return [game.mode, game.counts.slips, Math.round(game.metres)];
  };
  assert.deepEqual(play(1 / 60), play(1 / 60));
  assert.deepEqual(play(1 / 60), play(1 / 30));
});

test('una pausa larga entre cuadros no adelanta la partida', () => {
  const { game } = make();
  game.update(10);
  assert.ok(game.time <= 0.26);
});

test('notas de letra', () => {
  const of = (over, slips) => grade({ over, counts: { slips } });
  assert.deepEqual([of('win', 0), of('win', 2), of('win', 5), of('caught', 2), of('drain', 6)], ['S', 'A', 'B', 'C', 'D']);
});

// ---------- ajuste de dificultad ----------
function random(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
// Una persona: ve con demora, tiembla y tarda en agarrarlo.
function person({ delay, noise, grab }, level, seed) {
  const game = new Engine(level, { seed });
  const rnd = random(seed * 977 + 13);
  const seen = [];
  let wobble = 0;
  for (let i = 0; i < 60 * 400 && !game.over; i++) {
    seen.push(game.mode === 'air' ? game.land : game.soap + (game.soap - game.hand) * 0.5);
    if (i % 15 === 0) wobble = (rnd() - 0.5) * 2 * noise;
    game.move(seen[Math.max(0, i - Math.round(delay * 60))] + wobble);
    if (game.mode === 'pick' && game.since > grab) game.reach(true);
    game.update(DT);
  }
  return game.over === 'win';
}
const wins = (who, level) => Array.from({ length: 80 }, (_, i) => person(who, level, i + 1)).filter(Boolean).length / 80;
const GOOD = { delay: 0.14, noise: 0.12, grab: 0.7 };
const CLUMSY = { delay: 0.34, noise: 0.55, grab: 1.8 };

test('simulación: quien juega bien suele ganar y difícil cuesta más', () => {
  const rates = Object.keys(LEVELS).map((level) => wins(GOOD, level));
  assert.ok(rates[0] >= 0.9 && rates[1] >= 0.7, `${rates}`);
  assert.ok(rates[2] <= rates[0], `${rates}`);
});

test('simulación: con mucha torpeza no se gana en normal, y quieto nunca', () => {
  assert.ok(wins(CLUMSY, 'normal') <= 0.15);
  for (const level of Object.keys(LEVELS)) {
    const { game, run } = make(level);
    run(200);
    assert.ok(['caught', 'drain'].includes(game.over), level);
    assert.ok(game.gap <= START_GAP);
  }
});

// ---------- frases ----------
const all = Object.values(PHRASES).flat();

test('hay 60 frases o más, distintas y cortas', () => {
  assert.ok(all.length >= 60, `${all.length}`);
  assert.equal(new Set(all).size, all.length);
  for (const p of all) assert.ok(p.length <= 60, `${p.length}: ${p}`);
  for (const kind of ['start', ...TAUNTS, 'hug', 'caught', 'perfect', 'combo', 'slip', 'grab', 'drain', 'over', 'win']) assert.ok(PHRASES[kind].length >= 5, kind);
  for (const must of ['Ese jabón es mío, flaco', 'Hoy no te salva ni el Rexona', 'Con ese olor espantás hasta a las cucarachas', 'Dame el jabón que tengo el sobaco en estado de emergencia']) assert.ok(all.includes(must), must);
});

test('ninguna frase toca temas vedados', () => {
  const banned = /agach|c[áa]rcel|pres[oi]diari|\bpresos?\b|penal\b|\bcana\b|sex|\bbes[oa]|\bgay\b|marica|\bculo|\bcola\b|nalga|cachete|teta|pito|desnud|en bolas|toque(te)|manose|\bviol|te (mato|reviento|rompo|pego)|trompada|piña|cuchillo|gord[oa]|panz[ón]|pelad[oa]|enan[oa]|negr[oa]|jud[íi]|boliviano|paragua|villero|puto|trolo|mina\b|mierda|forro|boludo|pelotudo/i;
  for (const p of all) assert.ok(!banned.test(p), p);
});

test('las frases no se repiten seguidas y se agotan antes de volver', () => {
  const bag = new PhraseBag({ a: ['1', '2', '3'] });
  const said = Array.from({ length: 300 }, () => bag.next('a'));
  for (let i = 1; i < said.length; i++) assert.notEqual(said[i], said[i - 1]);
  assert.equal(new Set(said.slice(0, 3)).size, 3);
});

test('cada caída trae una frase de Cacho y el relator no se atropella', () => {
  const c = new Commentator(() => 0.99);
  const from = (kind, said) => {
    assert.ok(PHRASES[kind].includes(said?.text), `${kind}: ${said?.text}`);
    assert.equal(said.speaker, CACHO.includes(kind) ? 'cacho' : null);
  };
  from('start', c.say('start'));
  from('perfect', c.react({ type: 'catch', perfect: true }, 0));
  assert.equal(c.react({ type: 'catch', perfect: true }, 1), null);
  assert.equal(c.react({ type: 'catch', perfect: false }, 20), null);
  from('slip', c.react({ type: 'slip' }, 21));
  for (let i = 0; i < 20; i++) from('mid', c.taunt(5, 21.5 + i * 0.01));
  from('grab', c.react({ type: 'grab' }, 25));
  from('combo', c.react({ type: 'combo', n: 5 }, 27));
  from('hug', c.react({ type: 'hug' }, 27.1));
  for (const [reason, kind] of [['caught', 'caught'], ['drain', 'over'], ['win', 'win']]) from(kind, c.final(reason));
});

test('Cacho se pone más cargoso a medida que se acerca', () => {
  assert.deepEqual([10, 6, 3, 1, 0].map(tierAt), ['far', 'mid', 'close', 'top', 'top']);
  assert.ok(TAUNTS.reduce((n, k) => n + PHRASES[k].length, 0) >= 30);
  const c = new Commentator();
  for (const gap of [10, 6, 3, 1]) assert.ok(PHRASES[tierAt(gap)].includes(c.taunt(gap, 1).text));
  assert.equal(c.quietFor(4), 3);
});

// ---------- archivos ----------
test('cada efecto tiene su mp3 y su crédito CC0', () => {
  const files = readdirSync('assets/sfx').filter((f) => f.endsWith('.mp3'));
  const list = readFileSync('js/audio.js', 'utf8').match(/const FILES = \{([^}]+)\}/)[1];
  const expected = [...list.matchAll(/(\w+): (\d)/g)].flatMap(([, name, n]) => (Number(n) ? Array.from({ length: Number(n) }, (_, i) => `${name}${i + 1}.mp3`) : [`${name}.mp3`]));
  assert.deepEqual(files.sort(), expected.sort());
  const credits = readFileSync('assets/sfx/CREDITOS.md', 'utf8');
  for (const f of files) assert.match(credits, new RegExp(`\\| ${f.replace('.', '\\.')} \\|.*freesound\\.org.*CC0`), f);
});

test('cada frase y cada risa de Cacho tiene su voz grabada, y no sobra ninguna', () => {
  const expected = [...CACHO.flatMap((kind) => PHRASES[kind]), ...LAUGHS].map((text) => `${voiceFile(text)}.mp3`);
  assert.deepEqual(readdirSync('assets/voz').filter((f) => f.endsWith('.mp3')).sort(), expected.sort());
});

test('no se usa la voz del sistema: en iPhone corta el audio del juego', () => {
  for (const f of readdirSync('js', { recursive: true }).filter((f) => f.endsWith('.js'))) {
    assert.doesNotMatch(readFileSync(`js/${f}`, 'utf8'), /speechSynthesis/, f);
  }
});

test('las risas no se repiten seguidas y cuentan como que habló', () => {
  const c = new Commentator();
  let last = null;
  for (let i = 0; i < 40; i++) {
    const { text, speaker } = c.laugh(i);
    assert.notEqual(text, last);
    assert.equal(speaker, 'cacho');
    last = text;
  }
  assert.ok(LAUGHS.length >= 5);
  assert.equal(c.quietFor(40), 1);
});
