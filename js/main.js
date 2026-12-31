import { Engine, LEVELS, LIVES, START_GAP, grade } from './engine.js';
import { Commentator, tierAt } from './phrases.js';
import { preloadSounds, preloadVoices, Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const choice = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const CAPTION_SECONDS = 2.6;
const TITLES = { caught: '¡Te alcanzó!', drain: 'Se fue por la rejilla', win: '¡Ducha feliz!' };
const QUALITY_LABELS = { low: 'Baja', medium: 'Media', ultra: 'Ultra' };
const GRAB_RADIUS = 95; // píxeles alrededor del jabón que cuentan como agarrarlo
const number = (v) => Math.round(v).toLocaleString('es-AR');

const safe = (task) => {
  try {
    return task();
  } catch {
    return null; // modo privado: se juega sin guardar
  }
};
const store = {
  get: (key) => safe(() => localStorage.getItem(`ntj:${key}`)),
  set: (key, value) => safe(() => localStorage.setItem(`ntj:${key}`, value)),
};

let world = null;
let screen = 'boot';
let round = null; // partida en curso
let ended = null; // lo que muestra el mundo en la pantalla final
let sound = null;

// ---------- Pantallas ----------
function show(name) {
  screen = name;
  for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== name && !(name === 'paused' && el.id === 'play');
}

let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => ($('toast').hidden = true), 5000);
}

document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-go]');
  if (!target) return;
  stopRound();
  ended = null;
  show(target.dataset.go);
});

// ---------- Sonido ----------
// iPhone solo deja sonar desde un toque terminado, así que se prueba en cada uno.
// El juego nunca espera al audio.
function wakeSound() {
  if (!world) return;
  if (!sound) {
    sound = new Sound(musicMode());
    sound.voiceOn = choice('voice') === 'on';
    preloadVoices();
  }
  sound.touch();
}
for (const type of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, wakeSound, { capture: true, passive: true });

// En el menú suena el himno, salvo que se haya elegido otra cosa.
const musicMode = () => {
  const mode = choice('music');
  return mode === 'both' && !round ? 'disco' : mode;
};
const syncMusic = () => sound?.music?.setMode(musicMode());

// ---------- Ajustes ----------
const radio = (name, value) => document.querySelector(`input[name=${name}][value="${value}"]`);

/** Restaura lo elegido la vez pasada y avisa cada cambio. */
function setting(name, apply = () => {}) {
  const saved = radio(name, store.get(name));
  if (saved) saved.checked = true;
  for (const input of document.querySelectorAll(`input[name=${name}]`)) {
    input.addEventListener('change', () => {
      store.set(name, input.value);
      apply(input.value);
    });
  }
}
const MODE_NOTES = {
  play: () => `Llegá a los ${LEVELS[choice('difficulty')].goal} metros sin quedarte sin jabones y sin que te alcance Cacho.`,
  practice: () => 'En práctica no perdés jabones y Cacho no te alcanza: llegás hasta el final.',
};
const updateModeNote = () => ($('mode-note').textContent = MODE_NOTES[choice('mode')]());
setting('difficulty', updateModeNote);
setting('mode', updateModeNote);
updateModeNote();
setting('music', syncMusic);
setting('voice', (v) => setVoice(v));
setting('skin', (v) => world?.setSkin(Number(v)));
setting('quality', (v) => applyQuality(v));
function setVoice(value) {
  if (!sound) return;
  sound.voiceOn = value === 'on';
  if (!sound.voiceOn) sound.hush();
}
radio('quality-pause', choice('quality')).checked = true;
for (const input of document.querySelectorAll('input[name=quality-pause]')) {
  input.addEventListener('change', () => {
    radio('quality', input.value).checked = true;
    store.set('quality', input.value);
    applyQuality(input.value);
  });
}

let autoLevel = null;
function applyQuality(value) {
  radio('quality-pause', value).checked = true;
  world?.setQuality(value);
  showQuality();
}
function showQuality() {
  const text = choice('quality') === 'auto' && QUALITY_LABELS[autoLevel] ? `Auto está usando: ${QUALITY_LABELS[autoLevel]}` : '';
  for (const note of document.querySelectorAll('.quality-note')) note.textContent = text;
}

// ---------- Partida ----------
function start() {
  stopRound();
  ended = null;
  const practice = choice('mode') === 'practice';
  const level = choice('difficulty');
  const game = new Engine(level, { practice, seed: Math.floor(Math.random() * 2 ** 31), onEvent: onGameEvent });
  round = { game, level, practice, comments: new Commentator(), time: 0, paused: false, act: 'flex', nextTaunt: 8, nextLaugh: 13, flop: 0, drip: 1 };
  if (location.hostname === '127.0.0.1') globalThis.game = game; // para probar en la compu
  hud.reset();
  syncMusic();
  $('coach').textContent = COACH.carry;
  show('play');
  caption(round.comments.say('start'), true);
  keepAwake();
  if (document.hidden) pause();
}
$('start').addEventListener('click', start);
$('restart').addEventListener('click', start);
$('again').addEventListener('click', start);

const COACH = {
  carry: 'Deslizá el dedo para mover las manos\ny que el jabón no se te vaya de costado',
  air: '¡Saltó! Llevá las manos al círculo',
  pick: '¡Tocá el jabón antes de que llegue a la rejilla!',
};

// Lo que hace mientras corre: de lejos posa, después revolea la toalla y al final estira los brazos.
const ACTS = { far: ['flex', 'crab'], mid: ['whip', 'crab', 'flex'], close: ['whip', 'flex'], top: ['reach'] };
const CRACK_AT = 1.18; // segundos hasta el chasquido, igual que en el mundo 3D

const HAPTICS = { pop: 25, slip: [30, 30, 30], look: 90, grab: 20, drain: 120, hug: [80, 60, 80, 60, 160] };

function onGameEvent(e) {
  const { comments, game } = round;
  world.event(e);
  if (e.type in HAPTICS) navigator.vibrate?.(HAPTICS[e.type]);
  sounds(e, game);
  if (e.type === 'over') return finish(e.reason);
  if (e.type === 'look') {
    const acts = ACTS[tierAt(game.gap)];
    round.act = acts[game.counts.slips % acts.length];
    if (round.act === 'whip') sound?.crack(CRACK_AT, 0.9);
    round.nextTaunt = round.time + 9;
    return caption(comments.taunt(game.gap, round.time), true);
  }
  const phrase = comments.react(e, round.time);
  if (phrase) caption(phrase, e.type === 'hug');
}

function sounds(e, game) {
  if (!sound) return;
  const pan = Math.max(-0.7, Math.min(0.7, game.soap * 0.6));
  switch (e.type) {
    case 'step':
      return sound.play('step', { volume: 1.1, pan: e.foot * 0.25, echo: 0.55 });
    case 'pop':
      sound.play(e.kind === 'foam' ? 'splash' : 'thud', { volume: e.kind === 'foam' ? 1.6 : 0.8, echo: 0.5 });
      return sound.play('slip', { volume: 0.35, pan });
    case 'catch':
      return sound.play('squish', { volume: e.perfect ? 1 : 0.75, pan, rate: e.perfect ? 1.12 : 1 });
    case 'slip':
      sound.play('slip', { volume: 0.7, pan });
      return sound.play('thud', { volume: 1.5, pan: e.side * 0.4, echo: 1, delay: 0.45 });
    case 'look':
      return sound.music?.sting();
    case 'kick':
      return sound.play('thud', { volume: 0.8, rate: 1.3 });
    case 'grab':
      return sound.play('squish', { volume: 1.1, rate: 0.9 });
    case 'drain':
      return sound.play('gulp', { volume: 1.6, echo: 0.8 });
    case 'hug':
      sound.music?.sting();
      return sound.play('hug', { volume: 1.5, delay: 0.55, echo: 0.3 });
    case 'over':
      return sound.music?.end(e.reason === 'win');
  }
}

// Lo que suena todo el tiempo: duchas, goteo, y Cacho según lo cerca que esté.
function ambience(dt) {
  if (!sound?.alive) return sound?.revive();
  const game = round?.game;
  const live = game && !round.paused && screen === 'play';
  const facing = live && (game.mode === 'look' || game.mode === 'hug');
  const closeness = live ? game.closeness : 0;
  sound.music?.update(live ? (facing ? Math.max(0.85, closeness) : closeness) : 0);
  sound.loop('shower', live ? 0.5 : 0.22, { low: facing ? 5200 : 9000 });
  sound.loop('breath', !live || game.mode === 'count' ? 0 : facing ? 1.5 : closeness ** 1.6 * 1.1, { low: facing ? 0 : 1500 + closeness * 4500, rate: 0.92 + closeness * 0.25, echo: facing ? 0.1 : 0.5 });
  sound.loop('slide', live && game.mode === 'pick' ? 0.32 : 0, { echo: 0.6 });
  sound.loop('scrub', live && game.mode === 'hug' && game.progress > 0.3 ? 1.1 : 0, { echo: 0.15 });
  if (!live) return;
  round.drip -= dt;
  if (round.drip < 0) {
    round.drip = 0.6 + Math.random() * 2.4;
    sound.play('drip', { volume: 0.25 + Math.random() * 0.4, pan: Math.random() * 1.6 - 0.8, echo: 1.1 });
  }
  round.flop -= dt;
  if (round.flop < 0 && game.mode !== 'count' && !(game.mode === 'hug' && game.progress > 0.13)) {
    round.flop = 0.33 - closeness * 0.05;
    round.side = -(round.side ?? 1);
    sound.play('flop', { volume: facing ? 1.4 : 0.12 + closeness ** 1.4, pan: round.side * 0.2, echo: 0.9 - closeness * 0.5, low: facing ? 0 : 1300 + closeness * 6000 });
  }
}

// Mientras corrés también lo escuchás atrás, más seguido cuanto más cerca está.
function heckle() {
  const { game, comments, time } = round;
  if (game.mode !== 'carry' || time < round.nextTaunt || game.gap > 9 || game.bump.in < 1.2 || comments.quietFor(time) < 2.6) return;
  round.nextTaunt = time + 5 + game.gap * 0.7 + Math.random() * 3;
  caption(comments.taunt(game.gap, time), true);
  if (Math.random() < 0.45) sound?.crack(0.5, 0.15 + game.closeness * 0.45);
}

// De frente se lo oye pleno; atrás, más lejano, apagado y con más eco.
function shout(text) {
  const { game } = round;
  const near = game.closeness;
  if (['look', 'hug'].includes(game.mode)) sound?.say(text, { volume: 1.25, echo: 0.3 });
  else sound?.say(text, { volume: 0.6 + near * 0.5, echo: 0.9 - near * 0.5, low: 3200 + near * 9000 });
}

// Risa de villano entre frase y frase: cada 15 segundos de lejos, cada 6 si lo tenés encima.
function cackle() {
  const { game, comments, time } = round;
  if (game.mode !== 'carry' || time < round.nextLaugh || sound?.talking || comments.quietFor(time) < 3) return;
  round.nextLaugh = time + 15 - game.closeness * 9 + Math.random() * 4;
  round.nextTaunt = Math.max(round.nextTaunt, time + 4);
  caption(comments.laugh(time), true);
}

function caption({ text, speaker }, aloud = false) {
  const box = $('caption');
  $('caption-text').textContent = text;
  box.classList.toggle('cacho', speaker === 'cacho');
  box.classList.toggle('big', ['look', 'hug'].includes(round.game.mode));
  box.hidden = true;
  void box.offsetWidth; // reinicia la animación
  box.hidden = false;
  round.captionUntil = round.time + CAPTION_SECONDS;
  if (speaker === 'cacho' && aloud) shout(text);
}

// El HUD es DOM: solo se toca lo que cambió.
const hud = {
  last: {},
  set(key, value, apply) {
    if (this.last[key] === value) return;
    this.last[key] = value;
    apply(value);
  },
  reset() {
    this.last = {};
    $('caption').hidden = true;
    $('count').textContent = '';
  },
  update() {
    const { game, time } = round;
    const { goal } = game.rules;
    this.set('score', Math.round(game.score), (v) => ($('hud-score').textContent = number(v)));
    this.set('combo', game.multiplier, (v) => ($('hud-combo').textContent = `x${v}`));
    this.set('metres', Math.floor(game.metres), (v) => {
      $('hud-metres').textContent = `${v}/${goal} m`;
      $('hud-progress').style.transform = `scaleX(${v / goal})`;
    });
    this.set('lives', game.lives, (v) => {
      [...$('hud-lives').children].forEach((icon, i) => icon.classList.toggle('lost', i >= v));
      $('hud-lives').setAttribute('aria-label', `Jabones: ${v} de ${LIVES}`);
    });
    this.set('closeness', Math.round(game.closeness * 100), (v) => {
      $('chase-fill').style.width = `${v}%`;
      $('chase-face').style.left = `${v}%`;
      $('hud-chase').setAttribute('aria-valuenow', v);
    });
    this.set('gap', Math.ceil(Math.min(START_GAP, game.gap)), (v) => ($('hud-gap').textContent = `${v} m`));
    this.set('near', game.near, (v) => $('hud-chase').classList.toggle('near', v));
    this.set('mode', game.mode, (mode) => {
      $('floor-hint').hidden = mode !== 'pick';
      $('play').classList.toggle('looking', mode === 'look' || mode === 'hug');
      if (mode === 'air' && game.counts.catches < 2) $('coach').textContent = COACH.air;
      if (mode === 'carry') $('coach').textContent = COACH.carry;
    });
    const teach = (time < 9 && ['count', 'carry'].includes(game.mode)) || (game.mode === 'air' && game.counts.catches < 2);
    this.set('coach', teach, (v) => $('coach').classList.toggle('gone', !v));
    const left = game.mode === 'count' ? Math.max(1, Math.ceil((1 - game.progress) * 3)) : 0;
    this.set('count', left, (v) => ($('count').textContent = v || ''));
    this.set('bump', (game.mode === 'carry' && game.bump.in < 1.5 && game.bump.kind) || '', (kind) => {
      $('warn').hidden = !kind;
      $('warn').textContent = kind === 'foam' ? '¡Espuma!' : '¡Permiso!';
    });
    if (round.captionUntil && time > round.captionUntil) {
      $('caption').hidden = true;
      round.captionUntil = 0;
    }
  },
};

function stopRound() {
  round = null;
  sound?.hush();
  sound?.resume();
  syncMusic();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

let wakeLock = null;
async function keepAwake() {
  try {
    const lock = await navigator.wakeLock?.request('screen');
    if (round) wakeLock = lock;
    else lock?.release().catch(() => {});
  } catch {
    wakeLock = null; // ahorro de batería: se juega igual
  }
}

// ---------- Controles ----------
// El dedo arrastra las manos desde donde estén; con mouse, las manos siguen al puntero.
let drag = null;
const reachPixels = () => Math.min(innerWidth, 520) * 0.3;
const playZone = $('play');
playZone.addEventListener('pointerdown', (e) => {
  if (e.target.closest('#pause')) return;
  e.preventDefault();
  if (!round || round.paused) return;
  drag = { id: e.pointerId, x: e.clientX };
  if (round.game.mode === 'pick') round.game.reach(world.distanceToSoap(e.clientX, e.clientY) < GRAB_RADIUS);
});
addEventListener('pointermove', (e) => {
  if (!round || round.paused || screen !== 'play') return;
  const { game } = round;
  if (e.pointerType === 'mouse') return game.move((e.clientX / innerWidth - 0.5) * innerWidth / reachPixels() / 1.2);
  if (drag?.id !== e.pointerId) return;
  game.move(game.target + (e.clientX - drag.x) / reachPixels());
  drag.x = e.clientX;
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => drag?.id === e.pointerId && (drag = null));
playZone.addEventListener('contextmenu', (e) => e.preventDefault());
// Safari de iPhone ignora touch-action en algunos gestos: se frena el scroll y el zoom a mano.
playZone.addEventListener('touchstart', (e) => e.target.closest('#pause') || e.preventDefault(), { passive: false });

const KEYS = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };
const held = new Set();
addEventListener('keydown', (e) => {
  if (screen === 'paused' && e.code === 'Escape') return resume();
  if (screen !== 'play' || e.target.closest?.('#pause')) return;
  if (e.code === 'Escape') return pause();
  if (e.code in KEYS) held.add(e.code);
  else if (e.code === 'Space' || e.code === 'Enter') e.repeat || round?.game.reach(true);
  else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());

function pause() {
  if (screen !== 'play' || !round) return;
  round.paused = true;
  held.clear();
  drag = null;
  sound?.pause();
  show('paused');
}
function resume() {
  if (!round) return;
  round.paused = false;
  sound?.resume();
  show('play');
  keepAwake();
}
$('pause').addEventListener('click', pause);
$('resume').addEventListener('click', resume);

function finish(reason) {
  const { game, comments, practice, level } = round;
  ended = { reason };
  const { metres, score, counts, maxCombo, time } = game;
  $('over-title').textContent = TITLES[reason];
  const phrase = comments.final(reason);
  $('over-phrase').textContent = phrase.speaker ? `Cacho: «${phrase.text}»` : phrase.text;
  $('grade').textContent = grade(game);
  $('final-score').textContent = `${number(score)} puntos`;
  const seconds = Math.round(time);
  $('final-run').textContent = `${Math.floor(metres)} m en ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const best = Number(store.get(`best:${level}`) || 0);
  $('best').textContent = practice ? 'Práctica: no cuenta para el récord' : score > best ? '¡Récord nuevo!' : `Tu récord: ${number(best)}`;
  if (!practice && score > best) store.set(`best:${level}`, score);
  const stats = { Atajadas: counts.catches, Seguidas: maxCombo, Caídas: counts.slips, 'A la rejilla': counts.drained };
  $('stats').replaceChildren(
    ...Object.entries(stats).map(([k, v]) => {
      const box = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      dd.textContent = v;
      box.append(dt, dd);
      return box;
    }),
  );
  $('share').onclick = () => share(`Hice ${number(score)} puntos y ${Math.floor(metres)} metros en No tires el jabón. A ver si me ganás.`);
  stopRound();
  show('over');
  if (phrase.speaker) sound?.say(phrase.text, { volume: 1.2 });
}

async function share(text) {
  const url = new URL('.', location.href).href;
  try {
    if (navigator.share) return await navigator.share({ title: 'No tires el jabón', text, url });
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('Copiado. Pegalo donde quieras.');
  } catch (error) {
    if (error.name !== 'AbortError') toast('No se pudo compartir.');
  }
}

// ---------- Bucle ----------
// El tiempo del juego sale de los cuadros, nunca del reloj del audio.
let frameId = 0;
let last = 0;
let failures = 0;
function frame(now) {
  frameId = requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  try {
    if (round && !round.paused && screen === 'play') {
      const { game } = round;
      for (const code of held) game.move(game.target + KEYS[code] * 2.8 * dt);
      round.time += dt;
      game.update(dt); // puede terminar la partida
      if (round) heckle();
      if (round) cackle();
      if (round) hud.update();
    }
    ambience(dt);
    const playing = round && (screen === 'play' || screen === 'paused');
    world.frame({
      view: playing ? 'play' : screen === 'over' && ended ? 'over' : 'home',
      reason: ended?.reason ?? null,
      now: now / 1000,
      game: round?.game,
      act: round?.act,
      paused: Boolean(round?.paused),
    });
    failures = 0;
  } catch (error) {
    console.error(error);
    if (++failures > 20) trouble('El juego se trabó. Podés reintentar o entrar con gráficos livianos.');
  }
}

document.addEventListener('visibilitychange', () => {
  if (!world) return;
  cancelAnimationFrame(frameId);
  if (document.hidden) {
    pause();
    sound?.pause();
  } else {
    if (screen !== 'paused') sound?.resume();
    last = performance.now();
    frameId = requestAnimationFrame(frame);
  }
});

// ---------- Arranque ----------
const flags = {
  get: (key) => safe(() => sessionStorage.getItem(`ntj:${key}`)),
  set: (key, value) => safe(() => (value ? sessionStorage.setItem(`ntj:${key}`, value) : sessionStorage.removeItem(`ntj:${key}`))),
};
const HELP_AFTER = 14000;
const LITE_AFTER = 25000;
let bootTimers = [];

/** Frena todo y deja elegir cómo volver a entrar. */
function trouble(message) {
  cancelAnimationFrame(frameId);
  bootTimers.forEach(clearTimeout);
  stopRound();
  sound?.pause();
  show('boot');
  $('boot-bar').hidden = true;
  $('boot-text').textContent = message;
  $('boot-help').hidden = false;
}
$('boot-retry').addEventListener('click', () => {
  flags.set('lite', '');
  location.reload();
});
$('boot-lite').addEventListener('click', () => {
  flags.set('lite', '1');
  location.reload();
});

async function boot() {
  const lite = flags.get('lite') === '1';
  bootTimers = [
    setTimeout(() => {
      $('boot-help').hidden = false;
      $('boot-lite').hidden = lite;
      $('boot-text').textContent = 'Está tardando más de lo normal. Podés esperar, reintentar o entrar con gráficos livianos.';
    }, HELP_AFTER),
    setTimeout(() => {
      if (lite || document.hidden) return;
      flags.set('lite', '1'); // una sola vez: la próxima ya entra liviano
      location.reload();
    }, LITE_AFTER),
  ];
  let module;
  try {
    module = await import('./world.js');
    const created = await module.World.create($('stage'), {
      lite,
      quality: lite ? 'low' : choice('quality'),
      skin: Number(choice('skin')),
      onProgress: (p) => ($('boot-bar').value = p),
      onQuality: (level) => {
        autoLevel = level;
        showQuality();
      },
      onLost: () => trouble('El celular cortó los gráficos para ahorrar memoria. Volvé a entrar.'),
    });
    world = created;
  } catch (error) {
    console.error(error);
    const webgl = document.createElement('canvas').getContext('webgl2');
    return trouble(webgl ? 'No pude cargar el juego. Revisá la conexión y probá de nuevo.' : 'Este navegador no puede dibujar el juego en 3D. Actualizalo o probá en otro.');
  }
  bootTimers.forEach(clearTimeout);
  if (lite) radio('quality', 'low').checked = radio('quality-pause', 'low').checked = true;
  show('home');
  preloadSounds();
  last = performance.now();
  if (!document.hidden) frameId = requestAnimationFrame(frame);
}
boot();
