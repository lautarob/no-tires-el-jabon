import { analyzeBeats, beatGrid, fitTaps } from './beat.js';
import { buildChart } from './chart.js';
import { DRAIN_TIME, Engine, grade, LIVES } from './engine.js';
import { Commentator } from './phrases.js';
import { BufferSource, ClockSource, decodeSong, gulp, liveliestStart, releaseAudio, renderDemo, splash, squeak, unlockAudio } from './audio.js';
import { LOCAL_TRACKS, downloadTrack, searchTracks } from './search.js';

const $ = (id) => document.getElementById(id);
const choice = (name) => document.querySelector(`input[name=${name}]:checked`).value;
const EXTERNAL_SECONDS = { short: 45, long: 100 };
const SHORT_SECONDS = 60;
const LEAD_IN = 2.4;
const TAPS_NEEDED = 12;
const HOME_PERIOD = 60 / 104;
const CAPTION_SECONDS = 2.6;
const TITLES = { caught: '¡Te alcanzó!', drain: 'Se fue por la rejilla', win: '¡Ducha feliz!' };
const QUALITY_LABELS = { low: 'Baja', medium: 'Media', ultra: 'Ultra' };

const store = {
  get(key) {
    try {
      return localStorage.getItem(`ntj:${key}`);
    } catch {
      return null; // modo privado: se juega sin guardar
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`ntj:${key}`, value);
    } catch {}
  },
};

let world = null;
let screen = 'boot';
let song = null; // { track, audio?: {buffer, beats, bpm, strengthAt}, kind: audio | clock }
let source = null;
let round = null; // partida en curso
let ended = null; // lo que muestra el mundo en la pantalla final
let job = 0; // descarta respuestas de pedidos viejos

// ---------- Pantallas ----------
function show(name) {
  screen = name;
  for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== name && !(name === 'paused' && el.id === 'play');
  if (name !== 'loading') $('toast').hidden = true;
}

let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => ($('toast').hidden = true), 6000);
}

let cancelLoading = () => {};
async function withLoading(text, back, task) {
  const id = ++job;
  const abort = new AbortController();
  cancelLoading = () => {
    job++;
    abort.abort();
    show(back);
  };
  $('loading-text').textContent = text;
  show('loading');
  try {
    return { value: await task(abort.signal), current: id === job };
  } catch (error) {
    if (id === job) {
      show(back);
      toast(error instanceof TypeError ? 'No hay conexión. Probá de nuevo.' : error.message);
    }
    return { current: false };
  }
}

$('cancel').addEventListener('click', () => cancelLoading());

document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-go]');
  if (!target) return;
  job++;
  stopRound();
  ended = null;
  if (target.dataset.go === 'search') openSearch();
  else show(target.dataset.go);
});

// ---------- Elegir canción ----------
function openSearch() {
  show('search');
  if (!$('results').childElementCount) runSearch('');
}

let searchId = 0;
async function runSearch(query) {
  const id = ++searchId;
  const status = $('search-status');
  status.textContent = 'Buscando...';
  $('results').replaceChildren();
  let tracks;
  let message;
  try {
    tracks = await searchTracks(query);
    message = query ? '' : 'Lo más escuchado del mes en Audius';
    if (!tracks.length) {
      tracks = LOCAL_TRACKS;
      message = 'No encontré nada con ese nombre. Audius tiene artistas independientes: probá con un género, o con una de estas.';
    }
  } catch (error) {
    tracks = LOCAL_TRACKS;
    message = error.message;
  }
  if (id !== searchId) return;
  status.textContent = message;
  $('results').append(...tracks.map(resultRow));
}

// Algunas portadas de Audius no cargan: en ese caso va el ícono del juego.
function setCover(img, src) {
  img.onerror = () => {
    img.onerror = null;
    img.src = 'icon.svg';
  };
  img.src = src || 'icon.svg';
}

function element(tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

function resultRow(track) {
  const li = element('li');
  const button = element('button');
  const img = element('img');
  img.alt = '';
  img.loading = 'lazy';
  setCover(img, track.cover);
  const text = element('div');
  text.append(element('strong', track.title), element('span', track.artist));
  button.append(img, text);
  button.addEventListener('click', () => pickTrack(track));
  li.append(button);
  return li;
}

$('search-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const query = $('query').value.trim();
  $('query').blur();
  runSearch(query);
});

async function pickTrack(track) {
  unlockAudio();
  const { value, current } = await withLoading('Bajando la canción...', 'search', async (signal) => {
    const data = await downloadTrack(track, (p) => ($('loading-text').textContent = `Bajando la canción... ${Math.round(p * 100)}%`), signal);
    if (!signal.aborted) $('loading-text').textContent = 'Buscando el ritmo...';
    return decodeSong(data);
  });
  if (current) ready({ kind: 'audio', track, audio: value, back: 'search' });
}

$('file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > 60e6) return toast('Ese archivo es muy grande. Probá con uno de menos de 60 MB.');
  unlockAudio();
  const { value, current } = await withLoading('Buscando el ritmo...', 'home', async () => decodeSong(await file.arrayBuffer()));
  const title = file.name.replace(/\.[^.]+$/, '');
  if (current) ready({ kind: 'audio', track: { id: `file:${title}`, title, artist: 'Tu archivo' }, audio: value, back: 'home' });
});

let demoSong = null;
$('demo').addEventListener('click', async () => {
  unlockAudio();
  const { current } = await withLoading('Armando el tema...', 'home', async () => {
    if (demoSong) return;
    const buffer = await renderDemo();
    demoSong = { buffer, ...analyzeBeats(buffer.getChannelData(0), buffer.sampleRate) };
  });
  if (current) ready({ kind: 'audio', track: { id: 'demo', title: 'Funk de la Jabonera', artist: 'Tema del juego' }, audio: demoSong, back: 'home' });
});

$('external-start').addEventListener('click', () => {
  ready({ kind: 'clock', track: { id: 'external', title: 'Tu música', artist: 'Suena en otra app' }, back: 'external' });
});

// ---------- Antes de jugar ----------
function ready(next) {
  song = next;
  const { track } = song;
  $('song-title').textContent = track.title;
  $('song-artist').textContent = track.artist;
  const bpm = song.audio?.bpm;
  $('song-bpm').textContent = bpm ? `${Math.round(bpm)} BPM` : 'El pulso lo marcás vos';
  setCover($('song-cover'), track.cover);
  $('song-credit').hidden = !track.page;
  if (track.page) {
    $('song-credit').href = track.page;
    $('song-credit').textContent = `Escuchar en ${track.source}`;
  }
  $('sync-row').hidden = song.kind !== 'audio';
  show('ready');
  $('ready').scrollTop = 0;
}

$('ready-back').addEventListener('click', () => show(song.back));

const updateModeNote = () =>
  ($('mode-note').textContent =
    choice('mode') === 'practice' ? 'En práctica no perdés jabones y Cacho no te alcanza: llegás hasta el final.' : 'Tocá el lado de la mano cuando llega el jabón.');
$('mode').addEventListener('change', updateModeNote);
updateModeNote();

// ---------- Ajustes guardados ----------
const radio = (name, value) => document.querySelector(`input[name=${name}][value="${value}"]`);

/** Restaura lo elegido la vez pasada y avisa cada cambio al mundo. */
function setting(name, apply) {
  const saved = radio(name, store.get(name));
  if (saved) saved.checked = true;
  for (const input of document.querySelectorAll(`input[name=${name}]`)) {
    input.addEventListener('change', () => {
      store.set(name, input.value);
      apply(input.value);
    });
  }
}
setting('skin', (v) => world?.setSkin(Number(v)));
setting('camera', (v) => world?.setCamera(v));
setting('quality', (v) => applyQuality(v));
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

const sync = $('sync');
sync.value = store.get('sync') || 0;
const showSync = () => ($('sync-value').textContent = `${sync.value > 0 ? '+' : ''}${sync.value} ms`);
showSync();
sync.addEventListener('input', () => {
  showSync();
  store.set('sync', sync.value);
});

$('start').addEventListener('click', start);

function start() {
  stopRound();
  ended = null;
  unlockAudio();
  if (song.kind === 'audio') return startAudio();
  releaseAudio();
  source = new ClockSource();
  calibrate();
}

async function startAudio() {
  const { audio } = song;
  const { duration } = audio.buffer;
  const short = choice('length') === 'short';
  // "Corta" juega el minuto con más ritmo, no el comienzo, que suele ser una intro.
  const from = short && duration > SHORT_SECONDS ? liveliestStart(audio, SHORT_SECONDS) : 0;
  const to = from ? from + SHORT_SECONDS : short ? Math.min(duration, SHORT_SECONDS) : duration;
  const chart = buildChart(audio.beats, {
    difficulty: choice('difficulty'),
    strengthAt: audio.strengthAt,
    from: from + 0.05,
    to: to - 0.5,
    seed: hash(song.track.id),
  });
  const player = new BufferSource(audio.buffer, from - LEAD_IN);
  source = player;
  try {
    await player.play();
  } catch (error) {
    return toast(error.message);
  }
  // Mientras arrancaba el audio pudo haberse salido o empezado otra.
  if (source !== player) return player.stop();
  begin(chart, -Number(sync.value) / 1000);
}

function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

// ---------- Marcar el pulso (música que no podemos analizar) ----------
let taps = [];
function calibrate() {
  taps = [];
  paintTaps();
  $('calibrate-note').textContent = 'Seguí el golpe principal con toques parejos.';
  show('calibrate');
}
const paintTaps = () => ($('tap-count').textContent = TAPS_NEEDED - taps.length);

$('calibrate').addEventListener('pointerdown', (e) => {
  if (e.target.closest('.back') || !source) return;
  e.preventDefault();
  const t = eventTime(e);
  if (taps.length && t - taps.at(-1) > 2) taps = []; // se cortó: arranca de nuevo
  if (taps.length && t - taps.at(-1) < 0.15) return;
  taps.push(t);
  paintTaps();
  $('tap-count').classList.remove('hit');
  void $('tap-count').offsetWidth;
  $('tap-count').classList.add('hit');
  if (taps.length < TAPS_NEEDED) return;
  const fit = fitTaps(taps);
  if (!fit || fit.error > 0.09) {
    taps = [];
    paintTaps();
    $('calibrate-note').textContent = 'Salió desparejo. Probá otra vez, siguiendo el bombo.';
    return;
  }
  const from = source.time() + 2.6;
  const to = from + EXTERNAL_SECONDS[choice('length')];
  const beats = beatGrid(fit.phase, fit.period, from, to);
  const chart = buildChart(beats, { difficulty: choice('difficulty'), from, to, seed: hash(song.track.id) });
  begin(chart, 0);
});

$('calibrate-back').addEventListener('click', () => {
  stopRound();
  show('ready');
});

// ---------- Partida ----------
function begin(chart, shift) {
  const practice = choice('mode') === 'practice';
  const game = new Engine(chart, { practice, adaptive: song.kind !== 'audio', onEvent: onGameEvent });
  game.shift = shift;
  const comments = new Commentator();
  round = { game, chart, comments, practice, start: source.time(), paused: false };
  hud.reset();
  $('coach').classList.remove('gone');
  $('coach').textContent = 'Tocá la mitad de la pantalla donde cae el jabón\nIzquierda o derecha, justo cuando llega';
  show('play');
  caption(comments.say('start'));
  keepAwake();
  if (document.hidden) pause();
}

function onGameEvent(e) {
  const { comments } = round;
  world.event(e);
  if (e.type === 'over') return finish(e.reason);
  const phrase = comments.react(e, source.time());
  if (phrase) caption(phrase);
  const audible = song.kind === 'audio';
  if (e.type === 'judge') {
    if (audible) squeak(e.kind === 'perfect');
    navigator.vibrate?.(e.kind === 'perfect' ? 20 : 10);
  } else if (e.type === 'slip') {
    if (audible) splash();
    navigator.vibrate?.([30, 30, 30]);
  } else if (e.type === 'grab') {
    if (audible) squeak(false);
  } else if (e.type === 'drain') {
    if (audible) gulp();
    navigator.vibrate?.(120);
  }
}

function caption({ text, speaker }) {
  const box = $('caption');
  $('caption-text').textContent = text;
  box.classList.toggle('cacho', speaker === 'cacho');
  box.hidden = true;
  void box.offsetWidth; // reinicia la animación
  box.hidden = false;
  round.captionUntil = source.time() + CAPTION_SECONDS;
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
  update(time) {
    const { game, start, chart } = round;
    this.set('score', game.score, (v) => ($('hud-score').textContent = v.toLocaleString('es-AR')));
    this.set('combo', game.combo, (v) => ($('hud-combo').textContent = `${v} seguidas · x${game.multiplier}`));
    this.set('metres', Math.floor(game.metres), (v) => ($('hud-metres').textContent = `${v} m`));
    this.set('lives', game.lives, (v) => {
      [...$('hud-lives').children].forEach((icon, i) => icon.classList.toggle('lost', i >= v));
      $('hud-lives').setAttribute('aria-label', `Jabones: ${v} de ${LIVES}`);
    });
    this.set('closeness', Math.round(game.closeness * 100), (v) => {
      $('chase-fill').style.width = `${v}%`;
      $('chase-face').style.left = `${v}%`;
      $('hud-chase').setAttribute('aria-valuenow', v);
    });
    this.set('near', game.near, (v) => $('hud-chase').classList.toggle('near', v));
    const length = chart.end + game.shift + 1.2 - start;
    this.set('progress', Math.round(Math.min(1, Math.max(0, (time - start) / length)) * 500), (v) => ($('hud-progress').style.transform = `scaleX(${v / 500})`));
    this.set('floor', game.floor?.side ?? 0, (side) => {
      $('floor-hint').hidden = !side;
      $('floor-hint').textContent = side ? `¡Juntalo! Tocá a la ${side < 0 ? 'izquierda ←' : 'derecha →'}` : '';
      $('zone-left').classList.toggle('target', side < 0);
      $('zone-right').classList.toggle('target', side > 0);
      if (side) $('coach').classList.add('gone');
    });
    // Cuenta regresiva antes del primer tiro.
    const first = game.notes[0];
    const until = first ? (game.noteTime(first) - time) / chart.period : 0;
    this.set('count', until > 1 && until <= 4 ? Math.ceil(until) - 1 : 0, (v) => ($('count').textContent = v || ''));
    if (round.captionUntil && time > round.captionUntil) {
      $('caption').hidden = true;
      round.captionUntil = 0;
    }
    if (time > start + 8) $('coach').classList.add('gone');
  },
};

function stopRound() {
  round = null;
  source?.stop();
  source = null;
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

// Convierte el instante real del toque (no el de proceso) a tiempo de canción.
function eventTime(e) {
  const lag = Math.max(0, Math.min(0.1, (performance.now() - e.timeStamp) / 1000));
  return source.time() - lag;
}

function tap(side, e) {
  if (!round || round.paused) return;
  const zone = $(side < 0 ? 'zone-left' : 'zone-right');
  zone.classList.remove('flash');
  void zone.offsetWidth;
  zone.classList.add('flash');
  round.game.press(side, eventTime(e));
}

const playZone = $('play');
playZone.addEventListener('pointerdown', (e) => {
  if (e.target.closest('#pause')) return;
  e.preventDefault();
  source?.revive?.();
  tap(e.clientX < innerWidth / 2 ? -1 : 1, e);
});
playZone.addEventListener('contextmenu', (e) => e.preventDefault());
// Safari de iPhone ignora touch-action en algunos gestos: se frena el scroll y el zoom a mano.
playZone.addEventListener('touchstart', (e) => e.target.closest('#pause') || e.preventDefault(), { passive: false });

const KEYS = { ArrowLeft: -1, KeyF: -1, ArrowRight: 1, KeyJ: 1 };
addEventListener('keydown', (e) => {
  if (screen === 'paused' && e.code === 'Escape') return $('resume').click();
  if (screen !== 'play') return;
  if (e.code === 'Escape') return pause();
  if (e.repeat || !(e.code in KEYS)) return;
  e.preventDefault();
  tap(KEYS[e.code], e);
});

function pause() {
  if (screen !== 'play' || !round) return;
  round.paused = true;
  source.pause();
  // Si la música suena en otra app no se puede frenar: hay que volver a marcar el pulso.
  $('resume').textContent = song.kind === 'clock' ? 'Volver a marcar el pulso' : 'Seguir';
  show('paused');
}
$('pause').addEventListener('click', pause);

$('resume').addEventListener('click', async () => {
  if (song.kind === 'clock') {
    round = null;
    return calibrate();
  }
  try {
    await source.play();
  } catch (error) {
    return toast(error.message);
  }
  if (!round) return;
  round.paused = false;
  show('play');
  keepAwake();
});
$('restart').addEventListener('click', start);
$('again').addEventListener('click', start);
$('quit').addEventListener('click', () => {
  stopRound();
  show('ready');
});

function finish(reason) {
  const { game, comments, practice, start } = round;
  ended = { at: performance.now() / 1000, reason, pose: game.soapPose(game.time), period: round.chart.period, closeness: game.closeness, combo: game.combo };
  const track = song.track;
  stopRound();
  $('over-title').textContent = TITLES[reason];
  const phrase = comments.final(reason);
  $('over-phrase').textContent = phrase.speaker ? `Cacho: «${phrase.text}»` : phrase.text;
  $('grade').textContent = grade(game.accuracy);
  $('final-score').textContent = `${game.score.toLocaleString('es-AR')} puntos`;
  const seconds = Math.max(0, Math.round(game.time - start));
  $('final-run').textContent = `${Math.floor(game.metres)} m en ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const key = `best:${track.id}:${choice('difficulty')}`;
  const best = Number(store.get(key) || 0);
  const ranked = !practice && song.kind !== 'clock';
  $('best').textContent = practice ? 'Práctica: no cuenta para el récord' : !ranked ? '' : game.score > best ? '¡Récord nuevo!' : `Tu récord: ${best.toLocaleString('es-AR')}`;
  if (ranked && game.score > best) store.set(key, game.score);
  const stats = {
    Precisión: `${Math.round(game.accuracy * 100)}%`,
    'Combo máx.': game.maxCombo,
    Resbalones: game.counts.slips,
    'A la rejilla': game.counts.drained,
  };
  $('stats').replaceChildren(
    ...Object.entries(stats).map(([k, v]) => {
      const box = element('div');
      box.append(element('dt', k), element('dd', v));
      return box;
    }),
  );
  $('share').onclick = async () => {
    const text = `Hice ${game.score.toLocaleString('es-AR')} puntos y ${Math.floor(game.metres)} metros con "${track.title}" en No tires el jabón. A ver si me ganás.`;
    const url = new URL('.', location.href).href;
    try {
      if (navigator.share) await navigator.share({ title: 'No tires el jabón', text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        toast('Copiado. Pegalo donde quieras.');
      }
    } catch (error) {
      if (error.name !== 'AbortError') toast('No se pudo compartir.');
    }
  };
  show('over');
}

// ---------- Bucle ----------
function worldState(now) {
  const seconds = now / 1000;
  if (round && (screen === 'play' || screen === 'paused')) {
    const { game, chart, paused } = round;
    const time = source.time();
    const beats = (time - (game.notes[0]?.time ?? 0) - game.shift) / chart.period;
    const next = game.nextNote;
    return {
      view: 'play',
      reason: null,
      now: seconds,
      beat: ((beats % 1) + 1) % 1,
      period: chart.period,
      pose: game.soapPose(time),
      next: next ? { side: next.side, until: next.time - time } : null,
      closeness: game.closeness,
      speed: paused ? 0 : game.speed,
      combo: game.combo,
      paused,
    };
  }
  const over = screen === 'over' ? ended : null;
  const period = over?.period ?? HOME_PERIOD;
  return {
    view: over ? 'over' : 'home',
    reason: over?.reason ?? null,
    now: seconds,
    beat: (seconds / period) % 1,
    period,
    // Si se fue por la rejilla, el jabón termina de irse aunque la partida haya acabado.
    pose: over?.pose?.mode === 'drain' ? { mode: 'drain', t: Math.min(1, (seconds - over.at) / DRAIN_TIME) } : (over?.pose ?? null),
    next: null,
    closeness: over?.closeness ?? 0.25,
    speed: 0,
    combo: over?.combo ?? 0,
    paused: false,
  };
}

let frameId = 0;
function frame(now) {
  frameId = requestAnimationFrame(frame);
  if (round && !round.paused && screen === 'play') {
    const time = source.time();
    round.game.update(time); // puede terminar la partida
    if (round) hud.update(time);
  }
  world.frame(worldState(now));
}

document.addEventListener('visibilitychange', () => {
  if (!world) return;
  cancelAnimationFrame(frameId);
  if (document.hidden) pause();
  else frameId = requestAnimationFrame(frame);
});

// ---------- Arranque ----------
$('boot-retry').addEventListener('click', () => location.reload());

async function boot() {
  let module;
  try {
    module = await import('./world.js');
    world = await module.World.create($('stage'), {
      quality: choice('quality'),
      camera: choice('camera'),
      skin: Number(choice('skin')),
      onProgress: (p) => ($('boot-bar').value = p),
      onQuality: (level) => {
        autoLevel = level;
        showQuality();
      },
    });
  } catch (error) {
    console.error(error);
    $('boot-bar').hidden = true;
    $('boot-retry').hidden = false;
    $('boot-text').textContent = module
      ? 'No pude dibujar el juego en 3D: este navegador no tiene WebGL2. Actualizalo o probá en otro.'
      : 'No pude cargar el juego. Revisá la conexión y probá de nuevo.';
    return;
  }
  show('home');
  if (!document.hidden) frameId = requestAnimationFrame(frame);
}
boot();
