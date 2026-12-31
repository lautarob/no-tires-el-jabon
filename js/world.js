// Mundo 3D en primera persona: vestuario, manos, jabón, Cacho, luz, cámara y calidad automática.
import * as THREE from 'three';
import { Corridor } from './world/corridor.js';
import { Floor } from './world/floor.js';
import { Actor, skinMaterial, skinTint } from './world/actors.js';
import { Effects } from './world/fx.js';

const SKINS = ['#f6d7c3', '#e8b894', '#cf9468', '#a86b42', '#7a4a2b', '#4a2c1c'];
const TOWELS = ['#2f63d6', '#18a7a0', '#f08a24', '#f2c62e', '#3f9d4a', '#8a4fd0'];
const LEVELS = ['low', 'medium', 'ultra'];
const SETTINGS = {
  low: { ratio: 1, shadow: 0, reflect: 0, crowd: 2, fx: 0.4, bloom: false, aniso: 1 },
  medium: { ratio: 1.5, shadow: 1024, reflect: 0.4, crowd: 4, fx: 0.8, bloom: false, aniso: 4 },
  ultra: { ratio: 2, shadow: 2048, reflect: 0.75, crowd: 6, fx: 1, bloom: true, aniso: 8 },
};
const MAPS = {
  wallA: 1, wallA_n: 0, wallA_r: 0, wallB: 1, wallB_n: 0, wallB_r: 0, floor: 1, floor_n: 0, floor_r: 0, foam: 1, terry: 1, terry_n: 0,
  cacho: 1, cacho_n: 0, player: 1, player_n: 0, eye: 1, browA: 1, browB: 1, hair: 1, teeth: 1,
};

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);
const AHEAD = v3(0, 0, -1);
const RIGHT = v3(1, 0, 0);
const PIT = v3(0.06, -0.01, -0.055); // del hombro al sobaco
const EYE = 1.6; // altura de los ojos
const PALMS = v3(0, 1.17, -0.62); // dónde van las manos

export class World {
  static async create(canvas, options = {}) {
    const world = new World(canvas, options);
    await world.#load(options.onProgress ?? (() => {}));
    return world;
  }

  constructor(canvas, { quality = 'auto', skin = 1, lite = false, onQuality = () => {}, onLost = () => {} } = {}) {
    this.canvas = canvas;
    this.onQuality = onQuality;
    this.lite = lite; // carga liviana: texturas a la mitad y calidad Baja
    if (lite) this.auto = 'low';
    this.ceiling = matchMedia('(pointer: coarse)').matches ? 1 : 2; // en celulares, Ultra solo a mano: cuida memoria y batería
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      onLost();
    });
    this.skin = skin;
    this.quality = quality;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lite, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#a9c9c8');
    this.scene.fog = new THREE.Fog('#a9c9c8', 5, 27);
    this.camera = new THREE.PerspectiveCamera(66, 1, 0.03, 60);
    this.camera.layers.enable(1); // lo que no aporta en el espejo ni en el reflejo del piso
    this.eye = v3(0, 2.3, 3.2);
    this.look = v3(0, 1.2, -2);
    this.travel = 0;
    this.last = 0;
    this.frames = 0;
    this.stats = { sum: 0, n: 0, calm: 0, blocked: null };
    this.soapAt = v3(0, 1.3, -0.4);
    this.kick = 0;
    this.shake = 0;
    if (location.hostname === '127.0.0.1') globalThis.world = this; // para probar en la compu
  }

  async #load(onProgress) {
    let done = 0;
    const total = Object.keys(MAPS).length + 5;
    const step = (value) => {
      onProgress(++done / total);
      return value;
    };
    // Cada archivo tiene su límite de tiempo y dos reintentos: una bajada colgada no traba el inicio.
    const grab = async (url) => {
      for (let attempt = 0; ; attempt++) {
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout?.(12000 + attempt * 8000) });
          if (!response.ok) throw new Error(`${url}: ${response.status}`);
          return await response.arrayBuffer();
        } catch (error) {
          if (attempt === 2) throw error;
        }
      }
    };
    const gltf = new THREE.GLTFLoader().setMeshoptDecoder(THREE.MeshoptDecoder);
    const tex = {};
    const flipped = new Set(['wallA', 'wallA_n', 'wallA_r', 'wallB', 'wallB_n', 'wallB_r', 'floor', 'floor_n', 'floor_r', 'foam', 'terry', 'terry_n']);
    const jobs = Object.entries(MAPS).map(async ([name, color]) => {
      const blob = new Blob([await grab(`assets/tex/${name}.webp`)], { type: 'image/webp' });
      const image = await decodeImage(blob, this.lite);
      const t = new THREE.Texture(image);
      t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.flipY = flipped.has(name); // las de los modelos glTF van sin invertir
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      tex[name] = step(t);
    });
    const model = async (name) => step(await gltf.parseAsync(await grab(`assets/${name}.glb`), ''));
    const light = async () => step(hdrTexture(new THREE.HDRLoader().parse(await grab('assets/locker.hdr'))));
    const [hdr, cacho, player, extra, hand] = await Promise.all([light(), model('cacho'), model('player'), model('extra'), model('hand'), ...jobs]);
    this.tex = tex;
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromEquirectangular(hdr).texture;
    this.scene.environmentIntensity = 0.62;
    hdr.dispose();
    pmrem.dispose();
    this.#build(cacho, player, extra, hand);
    // Dibuja un cuadro de cada vista antes de empezar: así los materiales ya están compilados
    // y la primera caída o un cambio de calidad no traban la partida.
    const quality = this.quality;
    const first = quality === 'auto' ? (this.auto ?? 'medium') : quality;
    this.warming = true;
    this.quality = first;
    this.#apply(first);
    const fake = { mode: 'carry', progress: 0, hand: 0, soap: 0, gap: 6, closeness: 0.4, speed: 2.5, bump: { in: 2, kind: 'foam', side: 1 }, combo: 0 };
    for (const mode of ['home', 'carry', 'look', 'hug']) {
      this.frame({ view: mode === 'home' ? 'home' : 'play', now: performance.now() / 1000, game: { ...fake, mode, progress: 0.5 } });
      await new Promise((done) => setTimeout(done, 0));
    }
    this.warming = false;
    this.travel = 0;
    this.stage = null;
    this.setQuality(quality);
    onProgress(1);
  }

  #build(cacho, player, extra, hand) {
    const { scene, tex } = this;
    tex.strands = strandTexture();
    this.corridor = new Corridor(tex);
    this.floor = new Floor(tex);
    scene.add(this.corridor.group, this.floor.mesh);
    this.fx = new Effects(scene, tex);

    this.key = new THREE.DirectionalLight('#fff4e2', 2.6);
    this.key.position.set(1.1, 5, 1.6);
    Object.assign(this.key.shadow.camera, { left: -2.6, right: 2.6, top: 3.4, bottom: -4.2, near: 0.5, far: 9 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 5;
    scene.add(this.key, this.key.target, new THREE.HemisphereLight('#e8fbff', '#5c7f80', 0.7));
    this.fill = new THREE.PointLight('#9fe9ff', 5, 9, 1.8);
    scene.add(this.fill);

    this.player = new Actor(player.scene, player.animations, tex, { skin: 'player', towel: '#f3f1ea', sole: '#d8456f', strap: '#ffffff' });
    this.cacho = new Actor(cacho.scene, cacho.animations, tex, { skin: 'cacho', towel: '#d2202c' });
    for (const a of [this.player, this.cacho]) {
      a.root.rotation.y = Math.PI;
      a.root.position.y = 0.026;
      scene.add(a.root);
    }

    this.crowd = Array.from({ length: 6 }, (_, i) => {
      const root = THREE.cloneSkinned(extra.scene);
      const a = new Actor(root, extra.animations, tex, { skin: 'player', tint: skinTint(SKINS[(i * 5 + 1) % 6]), towel: TOWELS[i], sole: '#26323a', strap: '#e8e8e8', shadow: false });
      a.materials.hairmesh?.color.set(['#5a4636', '#201812', '#8d6a43', '#2b211b', '#b9b2aa', '#3a2417'][i]);
      root.rotation.y = Math.PI;
      root.scale.setScalar(0.96 + ((i * 7) % 5) * 0.022);
      root.position.set((i % 2 ? 1 : -1) * (1.13 + ((i * 3) % 4) * 0.03), 0.026, -5 - i * 4.4);
      a.mixer.setTime(i * 0.31);
      a.gait.walk = 1;
      scene.add(root);
      return a;
    });

    // Manos en primera persona: un solo modelo, espejado para la derecha
    this.handSkin = skinMaterial({ map: tex.player, normalMap: tex.player_n, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.4 });
    let geometry;
    hand.scene.traverse((o) => o.isMesh && (geometry = o));
    this.hands = [-1, 1].map((side) => {
      const mesh = side < 0 ? geometry : geometry.clone();
      mesh.material = this.handSkin;
      mesh.morphTargetInfluences = [0];
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      const group = new THREE.Group();
      group.add(mesh);
      group.scale.set(side < 0 ? 1 : -1, 1, 1);
      scene.add(group);
      return { side, group, mesh };
    });
    this.setSkin(this.skin);

    // Esponja de Cacho
    const pores = spongeTexture();
    this.sponge = new THREE.Mesh(new THREE.RoundedBoxGeometry(0.17, 0.075, 0.11, 4, 0.018), new THREE.MeshStandardMaterial({ color: '#f5c93a', roughness: 0.95, map: pores, bumpMap: pores, bumpScale: 3 }));
    this.sponge.visible = false;
    scene.add(this.sponge);
    // El sobaco: mechón y gotas de transpiración
    this.tuft = new THREE.Group();
    const hairs = Array.from({ length: 70 }, () => {
      const [a, d, len] = [Math.random() * 6.3, Math.sqrt(Math.random()), 0.022 + Math.random() * 0.026];
      const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
      const bend = new THREE.QuadraticBezierCurve3(v3(), v3(x * 0.012, y * 0.01, -len * 0.7), v3(x * 0.018, y * 0.02 - len * 0.7, -len));
      return new THREE.TubeGeometry(bend, 5, 0.0007, 4).translate(x * 0.014, y * 0.04, 0);
    });
    this.tuft.add(new THREE.Mesh(THREE.mergeGeometries(hairs), new THREE.MeshStandardMaterial({ color: '#1d130d', roughness: 0.5 })));
    this.sweat = [0, 1, 2, 3].map((i) => {
      const drop = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 12, 10), new THREE.MeshPhysicalMaterial({ color: '#dff4ff', roughness: 0.03, transparent: true, opacity: 0.8, envMapIntensity: 2 }));
      drop.userData.phase = i / 4;
      this.tuft.add(drop);
      return drop;
    });
    this.tuft.visible = false;
    scene.add(this.tuft);
    // Vaho verde del sobaco
    this.stink = Array.from({ length: 7 }, (_, i) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fx.steam[0].material.map, color: '#8fbf3a', transparent: true, opacity: 0, depthWrite: false }));
      s.userData.phase = i / 7;
      scene.add(s);
      return s;
    });

    // Toalla de mano que revolea como látigo (la otra la lleva bien puesta)
    const strip = new THREE.PlaneGeometry(1, 1, 3, 18);
    this.whip = new THREE.Mesh(strip, new THREE.MeshStandardMaterial({ color: '#ffd84a', map: tex.terry, normalMap: tex.terry_n, roughness: 0.95, side: THREE.DoubleSide }));
    this.whip.frustumCulled = false;
    this.whip.castShadow = true;
    this.whip.visible = false;
    scene.add(this.whip);

    // Jabón
    const soap = new THREE.Mesh(
      new THREE.RoundedBoxGeometry(0.125, 0.05, 0.08, 6, 0.024),
      new THREE.MeshPhysicalMaterial({ color: '#ff6fae', roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.08, bumpMap: soapTexture(), bumpScale: 1.4, envMapIntensity: 1.5, emissive: '#ff3f92', emissiveIntensity: 0.12 }),
    );
    soap.castShadow = true;
    this.soap = soap;
    scene.add(soap);

    // Rejilla a la que se va el jabón
    this.drains = [-1, 1].map((s) => {
      const g = new THREE.Group();
      const steel = new THREE.MeshStandardMaterial({ color: '#aab4b8', metalness: 1, roughness: 0.28 });
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.24, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#020405' }));
      hole.position.y = 0.006;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.022, 10, 40).rotateX(Math.PI / 2), steel);
      rim.position.y = 0.012;
      g.add(hole, rim);
      for (let i = -3; i <= 3; i++) {
        const w = 2 * Math.sqrt(0.24 ** 2 - (i * 0.07) ** 2);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.014, 0.02), steel);
        bar.position.set(0, 0.014, i * 0.07);
        g.add(bar);
      }
      g.position.set(s * 0.62, 0, -2.5);
      g.visible = false;
      scene.add(g);
      return g;
    });

    // Sombra simple para la calidad baja
    this.blobs = [0, 1].map(() => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }));
      m.position.y = 0.01;
      scene.add(m);
      return m;
    });
  }

  // ---------- Ajustes ----------
  setQuality(quality) {
    this.quality = quality;
    this.stats = { sum: 0, n: 0, calm: 0, blocked: null };
    this.#apply(quality === 'auto' ? (this.auto ?? 'medium') : quality);
  }

  #apply(level) {
    this.level = level;
    if (this.quality === 'auto') this.auto = level;
    const s = SETTINGS[level];
    this.settings = s;
    this.ratio = Math.min(window.devicePixelRatio || 1, s.ratio);
    this.size = null;
    // Sin sombras se apaga su intensidad en vez de la luz: no hay que recompilar materiales.
    this.key.castShadow = true;
    this.key.shadow.intensity = s.shadow ? 1 : 0;
    this.key.shadow.autoUpdate = s.shadow > 0;
    if (s.shadow && this.key.shadow.mapSize.x !== s.shadow) {
      this.key.shadow.mapSize.set(s.shadow, s.shadow);
      this.key.shadow.map?.dispose();
      this.key.shadow.map = null;
    }
    this.blobs.forEach((b) => (b.visible = !s.shadow));
    this.floor.setReflection(s.reflect);
    this.fx.setDensity(s.fx);
    this.crowd.forEach((a, i) => (a.root.visible = i < s.crowd));
    for (const t of Object.values(this.tex)) {
      if (t.anisotropy === s.aniso) continue;
      t.anisotropy = s.aniso;
      t.needsUpdate = true;
    }
    this.composer?.dispose();
    this.composer = null;
    if (s.bloom) {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new THREE.EffectComposer(this.renderer, target);
      this.composer.addPass(new THREE.RenderPass(this.scene, this.camera));
      this.composer.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.55, 1.7));
      this.composer.addPass(new THREE.OutputPass());
    }
    if (!this.warming) this.onQuality(level);
  }

  // Baja o sube la calidad según los cuadros por segundo reales. Subir puede dar un tirón,
  // así que solo pasa fuera de la partida.
  #measure(raw, playing) {
    if (raw > 0.25) return; // la pestaña estuvo tapada
    const s = this.stats;
    s.sum += raw;
    if (++s.n < 75) return;
    const ms = (s.sum / s.n) * 1000;
    s.sum = s.n = 0;
    this.fps = 1000 / ms;
    if (this.quality !== 'auto') return;
    const i = LEVELS.indexOf(this.level);
    if (ms > 23) {
      s.calm = 0;
      if (this.ratio > 1 && ms < 32) {
        this.ratio = Math.max(1, this.ratio - 0.25);
        this.size = null;
      } else if (i > 0) {
        s.blocked = this.level;
        this.#apply(LEVELS[i - 1]);
      }
    } else if (!playing && !this.lite && ms < 17.6 && i < this.ceiling && s.blocked !== LEVELS[i + 1] && ++s.calm >= 4) {
      s.calm = 0;
      this.#apply(LEVELS[i + 1]);
    }
  }

  setSkin(index) {
    this.skin = index;
    const tint = skinTint(SKINS[index] ?? SKINS[1]);
    this.player?.setTint(tint);
    this.handSkin?.color.copy(tint);
  }

  // ---------- Eventos del juego ----------
  event(e) {
    if (e.type === 'catch') {
      this.kick = 1;
      this.fx.burst(this.soapAt, e.perfect ? 12 : 6, { speed: 0.6, size: 0.03, color: e.perfect ? '#ffd9ec' : '#ffffff' });
    } else if (e.type === 'pop') {
      this.shake = 0.7;
      this.fx.burst(this.soapAt, 8, { speed: 0.7, size: 0.03 });
      if (e.kind === 'foam') this.fx.burst(v3(0, 0.1, -0.7), 18, { speed: 1.6, size: 0.09 });
    } else if (e.type === 'slip') {
      this.shake = 1;
      this.fx.burst(this.soapAt, 8, { speed: 0.6, size: 0.03 });
    } else if (e.type === 'grab') {
      this.fx.burst(this.soapAt, 14, { speed: 1.2, size: 0.06, color: '#d8f7ff' });
    } else if (e.type === 'drain') {
      this.fx.burst(this.soapAt, 16, { speed: 1.1, size: 0.06, color: '#cfe9ef' });
    } else if (e.type === 'combo') {
      this.fx.burst(v3(0, 1.35, -1), 20, { speed: 1.2, size: 0.07 });
    }
  }

  /** Distancia en píxeles entre un toque y el jabón en pantalla. */
  distanceToSoap(x, y) {
    const p = this.soap.position.clone().project(this.camera);
    return Math.hypot(((p.x + 1) / 2) * this.width - x, ((1 - p.y) / 2) * this.height - y);
  }

  // ---------- Cuadro ----------
  #resize() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const key = `${w}x${h}@${this.ratio}`;
    if (key === this.size) return;
    this.size = key;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.ratio);
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
  }

  frame(state) {
    const now = state.now;
    const raw = now - this.last;
    this.last = now;
    const dt = clamp(raw, 0, 0.05);
    if (!this.warming) this.#measure(raw, state.view === 'play');
    this.#resize();
    this.frames++;
    const step = state.paused ? 0 : dt;
    if (state.view !== this.stage) {
      this.stage = state.view;
      this.cut = true;
      this.since = now;
    }
    const speed = state.view === 'play' ? state.game.speed : state.view === 'home' ? 2.9 : 0;
    this.pace = mix(this.pace ?? speed, speed, Math.min(1, dt * 6));
    const moved = this.pace * step;
    this.travel += moved;
    this.kick = Math.max(0, this.kick - dt * 6);
    this.shake = Math.max(0, this.shake - dt * 2.6);

    this.corridor.update(this.travel);
    this.floor.update(this.travel, now);
    this.fx.update(step, now, moved, this.travel);
    this.key.intensity = (state.view === 'home' ? 1.25 : 2.1) + 0.5 * Math.cos((this.travel / 6) * Math.PI * 2);

    const play = state.view === 'play';
    [this.fx.shower, this.fx.ball, this.fx.dots, ...this.fx.lather].forEach((o) => (o.visible = false));
    this.hands.forEach((h) => (h.group.visible = play));
    this.player.root.visible = !play;
    this.whip.visible = this.tuft.visible = this.sponge.visible = this.fx.trap.visible = this.fx.ring.visible = this.fx.goal.visible = false;
    this.stink.forEach((s) => (s.visible = false));
    if (play) this.#poseFirst(state.game, step, now, state.act ?? 'whip');
    else if (state.view === 'over') this.#poseOver(state, step, now);
    else this.#poseHome(step, now);
    this.#crowd(step, moved, state);
    if (!play) this.#camera(state, dt, now);
    this.blobs[0].visible = !this.settings.shadow && !play;
    this.blobs[0].position.set(this.player.root.position.x, 0.012, this.player.root.position.z);
    this.blobs[1].position.set(this.cacho.root.position.x, 0.012, this.cacho.root.position.z);
    this.#render();
  }

  #crowd(dt, moved, state) {
    const bump = state.view === 'play' && state.game.bump.kind === 'man' && ['carry', 'air'].includes(state.game.mode) ? state.game.bump : null;
    this.crowd.forEach((a, i) => {
      if (i === 0) {
        // El primero se cruza justo cuando el motor anunció el empujón.
        if (bump && bump.in < 6 && !this.pusher) this.pusher = { side: bump.side };
        if (this.pusher) {
          const rel = Math.max(0.6, this.pace - 1.25);
          if (bump && bump.in < 6) this.pusher.z = -0.25 - bump.in * rel;
          else this.pusher.z += moved - 1.25 * dt;
          const close = smooth(-5, -0.4, this.pusher.z);
          a.root.position.set(-this.pusher.side * mix(1.13, 0.5, close), 0.026, this.pusher.z);
          a.root.visible = true;
          a.animate(dt, { walk: 1, rate: 1.05 });
          if (this.pusher.z > 4 || state.view !== 'play') this.pusher = null;
          return;
        }
      }
      if (!a.root.visible && i >= this.settings.crowd) return;
      a.root.position.z += moved - 1.25 * dt;
      if (a.root.position.z > 5) a.root.position.z -= 27 + i;
      if (a.root.position.z < -30) a.root.position.z += 27;
      a.root.visible = i < this.settings.crowd && !(state.view !== 'play' && Math.abs(a.root.position.z) < 3.5) && !(state.view === 'play' && a.root.position.z > 0.4);
      if (a.root.visible) a.animate(dt, { walk: 1, rate: 1.05 });
    });
  }

  #blink(actor, now, seed) {
    const t = (now + seed) % 3.7;
    actor.morph('blink', t < 0.13 ? Math.sin((t / 0.13) * Math.PI) : 0, 1);
  }

  // ---------- Primera persona ----------
  #poseFirst(game, dt, now, act) {
    const { mode } = game;
    const t = game.progress;
    const wide = this.width > this.height;
    const reach = wide ? 0.2 : 0.135; // metros que equivalen a 1 en el motor
    const running = clamp(this.pace / 2.5);
    const stride = this.travel * 2.73;
    const bob = Math.abs(Math.sin(stride)) * 0.028 * running;
    const roll = Math.sin(stride) * 0.012 * running;

    // Hacia dónde mira: adelante, al piso o para atrás.
    const back = mode === 'look' ? smooth(0, 0.14, t) * (1 - smooth(0.88, 1, t)) : mode === 'hug' ? smooth(0, 0.07, t) : 0;
    const down = mode === 'fall' ? smooth(0, 0.7, t) : mode === 'look' ? 1 - smooth(0, 0.1, t) + smooth(0.9, 1, t) : ['pick', 'drain'].includes(mode) ? 1 : mode === 'lift' ? 1 - smooth(0.3, 1, t) : 0;
    this.down = this.cut ? down : mix(this.down ?? 0, down, Math.min(1, dt * 14 + (this.warming ? 1 : 0)));
    const crouch = ['pick', 'drain', 'lift'].includes(mode) ? this.down : 0;

    // Manos
    const at = v3(game.hand * reach, PALMS.y + bob * 0.6 - this.kick * 0.018 + Math.sin(now * 2.2) * 0.003, PALMS.z);
    const tilt = clamp(game.soap - game.hand, -1, 1);
    const holding = mode === 'carry' || mode === 'air' || mode === 'count';
    this.carry = this.cut ? 1 : mix(this.carry ?? 1, holding || mode === 'lift' ? 1 : 0, Math.min(1, dt * 9));
    const lift = mode === 'lift' ? Math.sin(t * Math.PI) : 0;
    for (const { side, group, mesh } of this.hands) {
      group.position.set(at.x + side * 0.062, at.y - (1 - this.carry) * 0.5 - lift * 0.28 - tilt * side * 0.012, at.z - lift * 0.2 + (1 - this.carry) * 0.7);
      group.scale.set(side < 0 ? 0.92 : -0.92, 0.92, 0.92);
      group.rotation.set(0.06 + Math.sin(stride + side) * 0.02 * running, side * 0.1, -side * 0.2 - tilt * 0.09 + roll);
      const want = mode === 'air' ? 0.05 : 0.2 + Math.max(0, tilt * side) * 0.55 + this.kick * 0.5;
      mesh.morphTargetInfluences[0] = mix(mesh.morphTargetInfluences[0], want, Math.min(1, dt * 12));
    }

    // Jabón
    const soap = this.soap;
    soap.visible = !(mode === 'look' && back > 0.5) && mode !== 'hug';
    soap.scale.setScalar(0.95);
    const rel = game.soap - game.hand;
    const height = (x) => 0.043 + Math.abs(x) ** 2 * 0.012;
    this.drains.forEach((d) => (d.visible = false));
    if (mode === 'air') {
      const arc = 4 * t * (1 - t);
      this.soapAt.set(game.soap * reach, PALMS.y + 0.05 + arc * 0.34, PALMS.z - 0.01);
      soap.rotation.set(t * Math.PI * 2, 0.25 + t * 2, t * Math.PI * 2 * Math.sign(game.land - game.from || 1));
      // Marca dónde va a caer
      const { ring, goal } = this.fx;
      ring.visible = goal.visible = true;
      goal.position.set(game.land * reach, PALMS.y + 0.05, PALMS.z);
      ring.position.copy(goal.position);
      goal.scale.setScalar(0.12);
      ring.scale.setScalar(0.12 + (1 - t) * 0.22);
      goal.material.opacity = 0.9;
      ring.material.opacity = t;
      const good = Math.abs(game.land - game.hand) < 0.62;
      ring.material.color.set(good ? '#7dffda' : '#ff5a9f');
      goal.material.color.copy(ring.material.color);
    } else if (holding) {
      this.soapAt.set(game.soap * reach, at.y + height(rel), at.z - 0.015 + Math.sin(stride * 0.5) * 0.006);
      soap.rotation.set(0.05, 0.25 + rel * 0.7, -rel * 0.32 + roll * 2);
    } else if (mode === 'fall') {
      const side = game.side;
      this.soapAt.set(game.dropAt * reach + side * (0.05 + t * 0.12), Math.max(0.04, PALMS.y * (1 - t * t)), PALMS.z - t * 0.55);
      soap.rotation.set(t * 7, t * 3, -side * t * 8);
    } else {
      // En el piso, patinando hacia la rejilla
      const s = game.side ?? 1;
      const k = mode === 'pick' ? t : mode === 'drain' ? 1 : mode === 'lift' ? this.floorT ?? 0 : 0;
      if (mode === 'pick') this.floorT = t;
      const drain = this.drains[s < 0 ? 0 : 1];
      const dx = s * (wide ? 0.45 : 0.24);
      drain.visible = true;
      drain.position.set(dx, 0, -2.05);
      const goal = v3(mix(s * 0.12, dx, k) + Math.sin(k * 11) * (wide ? 0.4 : 0.2) * (1 - k), 0.045, mix(-1.2, -2.05, k));
      if (mode === 'drain') {
        soap.scale.setScalar(0.95 * (1 - smooth(0.05, 0.6, t)));
        goal.y -= t * 0.1;
      } else soap.scale.setScalar(1.5);
      if (mode === 'lift') goal.lerp(v3(at.x, at.y - lift * 0.28 + 0.05, at.z), smooth(0.35, 1, t));
      if (mode === 'lift') soap.scale.setScalar(mix(1.5, 0.95, t));
      this.soapAt.copy(goal);
      soap.rotation.set(0, k * 14, 0);
      if (mode === 'pick') {
        const { ring, goal: mark } = this.fx;
        ring.visible = mark.visible = true;
        ring.position.copy(goal);
        mark.position.copy(goal);
        mark.scale.setScalar(0.34);
        ring.scale.setScalar(0.36 + 0.12 * Math.abs(Math.sin(now * 7)));
        ring.material.opacity = mark.material.opacity = 1;
        ring.material.color.set('#ff5a9f');
        mark.material.color.set('#ffffff');
        if (this.frames % 5 === 0 && dt) this.fx.burst(goal, 1, { speed: 0.4, size: 0.04 });
      }
    }
    soap.position.copy(this.soapAt);

    // Espuma que se viene
    const { bump } = game;
    if ((mode === 'carry' || mode === 'air') && bump.kind === 'foam' && bump.in < 6) {
      this.fx.trap.visible = true;
      this.fx.trap.position.set(0, 0, -0.55 - bump.in * this.pace);
      this.fx.trap.scale.set(1.5, 0.9, 1.1);
    }

    const hugging = mode === 'hug';
    this.#cachoChase(game, hugging, t, dt, now, act);

    // Cámara
    const { camera } = this;
    const eye = v3(roll * 0.8 + game.hand * 0.02, EYE + bob - crouch * 0.28, 0);
    let yaw = back * Math.PI;
    let pitch = mix(wide ? -0.38 : -0.2, wide ? -0.74 : -0.98, this.down * (1 - back));
    if (back > 0) pitch = mix(pitch, -0.09, back);
    let fov = mix(wide ? 56 : 70, wide ? 36 : 48, mode === 'look' ? back : 0);
    if (hugging) {
      const squeeze = smooth(0.1, 0.2, t);
      const c = this.cacho.root.position;
      // La cara termina contra el sobaco.
      eye.lerp(v3(c.x + 0.28 + Math.sin(now * 7) * 0.012, 1.44 + Math.sin(now * 5.3) * 0.014, c.z - 0.33), squeeze);
      yaw += squeeze * 0.12 + Math.sin(now * 6) * 0.03 * squeeze;
      pitch += squeeze * 0.2;
      fov = mix(fov, 74, squeeze);
    }
    camera.fov = this.fov = fov;
    camera.clearViewOffset();
    camera.position.copy(eye);
    camera.rotation.set(0, 0, 0);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(pitch + Math.sin(now * 41) * 0.012 * this.shake, yaw - game.hand * 0.03 * (1 - back), roll * (1 - back) + Math.sin(now * 37) * 0.014 * this.shake);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.eye.copy(eye);
    this.cut = false;
    this.fill.position.set(back > 0.5 ? -0.9 : 0, 1.9, back > 0.5 ? -0.7 : -1.4);
    this.fill.intensity = back > 0.5 ? 2.2 : 5;
  }

  /**
   * Lo que hace Cacho mientras corre; time: segundos desde que empezó, weight: cuánto pesa la pose.
   * flex: doble bíceps. crab: pose de tapa de revista. whip: revolea la toalla y chasquea a los 1,18 s.
   */
  #act(name, time, weight, now) {
    const { cacho } = this;
    if (weight < 0.01 || name === 'reach') return;
    const c = cacho.root.position;
    const amount = weight;
    const pump = Math.sin(now * 7) * 0.025;
    if (name === 'flex') {
      for (const [side, s] of [['Left', -1], ['Right', 1]]) {
        cacho.reach(side, v3(c.x + s * (0.37 - pump), 1.83 + pump, c.z - 0.1), v3(s, 0.1, 0), { palm: v3(-s, 0, 0.3), fingers: v3(-s * 0.8, 0.35, 0), amount });
      }
      cacho.turn('Head', UP, Math.sin(now * 2.6) * 0.55 * weight); // se mira un brazo y el otro
    } else if (name === 'crab') {
      for (const [side, s] of [['Left', -1], ['Right', 1]]) {
        cacho.reach(side, v3(c.x + s * (0.07 + pump), 1.28 + pump, c.z - 0.36), v3(s, 0.35, -0.1), { palm: v3(-s * 0.4, 0, 1), fingers: v3(-s, -0.25, 0), amount });
      }
      cacho.turn('Spine', RIGHT, -0.18 * weight);
      cacho.turn('Head', v3(0, 0, 1), Math.sin(now * 7) * 0.06 * weight);
    } else {
      const spin = Math.min(time, 0.95) * 15;
      const snap = smooth(0.98, 1.18, time);
      const after = smooth(1.18, 1.7, time);
      const top = v3(c.x + 0.24 + Math.cos(spin) * 0.07, 2, c.z - 0.12 + Math.sin(spin) * 0.07);
      const hand = top.lerp(v3(c.x + 0.16, 1.45, c.z - 0.66), snap);
      cacho.reach('Right', hand, v3(1, 0.1, 0.2), { palm: v3(0, -0.4 - snap, -1), fingers: v3(-0.2, 1 - snap, -0.4 - snap), amount });
      cacho.reach('Left', v3(c.x - 0.36, 1.02, c.z + 0.02), v3(-1, 0.1, 0.5), { palm: v3(1, 0, 0), fingers: v3(0.8, -0.5, -0.4), amount }); // la otra a la cintura
      this.whip.visible = weight > 0.25;
      const base = cacho.palmPoint('Right', v3());
      const spot = this.whip.geometry.attributes.position;
      const length = 0.95;
      const rows = 19;
      const at = base.clone();
      const wide = v3();
      for (let row = 0; row < rows; row++) {
        const k = row / (rows - 1);
        // Cada tramo sigue al anterior con atraso: girando deja una curva; al chasquear, una onda.
        const angle = spin - k * 1.9;
        const round = v3(Math.cos(angle), -0.12 - k * 0.3, Math.sin(angle)).normalize();
        const lag = clamp(snap * 2 - k);
        const wave = Math.sin(k * 7 - time * 26) * 0.55 * (1 - after) * lag;
        const straight = v3(-0.1, wave - 0.1 - after * 2.4 * k, -1).normalize();
        const d = round.lerp(straight, lag).normalize();
        if (row) at.addScaledVector(d, length / (rows - 1));
        wide.crossVectors(d, Math.abs(d.y) > 0.95 ? RIGHT : UP).normalize().applyAxisAngle(d, 0.9).multiplyScalar(0.035 + 0.07 * Math.sqrt(k));
        for (let col = 0; col < 4; col++) {
          const w = (col / 3 - 0.5) * 2;
          spot.setXYZ(row * 4 + col, at.x + wide.x * w, at.y + wide.y * w + (col % 2) * 0.008, at.z + wide.z * w);
        }
      }
      spot.needsUpdate = true;
      this.whip.geometry.computeVertexNormals();
      if (snap > 0.97 && after < 0.12 && this.frames % 2 === 0) this.fx.burst(at, 3, { speed: 0.9, size: 0.03 });
    }
  }

  #cachoChase(game, hugging, t, dt, now, act) {
    const { cacho } = this;
    const z = hugging ? mix(Math.max(1.4, this.cachoZ ?? 1.4), 0.62, smooth(0, 0.13, t)) : 1.15 + game.gap * 0.62;
    this.cachoZ = hugging ? this.cachoZ : z;
    cacho.root.position.set(hugging ? -0.04 : 0.06 + Math.sin(now * 1.6) * 0.05, 0.026, z);
    const settled = hugging && t > 0.13;
    cacho.animate(dt, { run: settled ? 0 : 1, rate: 1.05 + game.closeness * 0.25 });
    cacho.root.updateMatrixWorld(true);
    const c = cacho.root.position;
    const beat = Math.sin(now * 9) * 0.05;
    if (hugging) {
      const wrap = smooth(0.04, 0.16, t);
      // Un brazo en alto por encima tuyo; el otro te refriega con la esponja.
      cacho.reach('Left', v3(mix(c.x - 0.45, c.x - 0.1, wrap), mix(1.5, 1.2, wrap), mix(c.z - 0.55, c.z - 0.62, wrap)), v3(-1, -0.4, 0), { palm: v3(0.3, 0, 1), fingers: v3(1, 0.2, 0) });
      cacho.reach('Right', v3(c.x + 0.36, mix(1.55, 2.02, wrap), c.z - mix(0.5, 0.3, wrap)), v3(1, 0.5, 0.1), { palm: v3(0, -0.4, 1), fingers: v3(-0.5, 0.8, -0.2) });
      const squeeze = Math.sin(now * 6) * 0.03 * wrap;
      cacho.turn('Spine1', RIGHT, -0.08 + squeeze);
      cacho.morph('smile', 1, dt);
      cacho.morph('open', 0.15 + 0.4 * Math.max(0, Math.sin(now * 8)), dt);
      cacho.bones.RightArm.getWorldPosition(this.tuft.position).add(PIT);
      this.tuft.visible = t > 0.05;
      this.tuft.rotation.z = Math.sin(now * 6) * 0.05;
      this.sweat.forEach((drop, i) => {
        const k = (now * 0.7 + drop.userData.phase) % 1;
        drop.position.set((i - 1.5) * 0.017, -0.02 - k * k * 0.3, -0.03);
        drop.scale.set(1, 1 + k * 1.2, 1);
      });
      if (settled) {
        const rub = now * 7;
        const e = this.camera.position;
        this.sponge.visible = t > 0.3;
        this.sponge.position.set(e.x + Math.sin(rub) * 0.09, e.y - 0.1 + Math.cos(rub * 2) * 0.02, e.z + 0.27);
        this.sponge.scale.setScalar(0.72);
        this.sponge.rotation.set(0.9, 0.35, Math.sin(rub) * 0.25);
        if (t > 0.3 && dt && this.frames % 2 === 0) this.fx.burst(this.sponge.position, 1, { speed: 0.35, size: 0.035 });
        this.stink.forEach((s) => {
          const k = (now * 0.45 + s.userData.phase) % 1;
          s.visible = true;
          s.position.set(e.x + Math.sin(k * 9 + s.userData.phase * 20) * 0.13, e.y - 0.12 + k * 0.4, e.z + 0.3);
          s.scale.setScalar(0.12 + k * 0.2);
          s.material.opacity = Math.sin(k * Math.PI) * 0.75;
        });
      }
    } else {
      const time = game.mode === 'look' ? t * 2.3 : 0;
      const posing = act === 'reach' ? 0 : smooth(0.05, 0.3, time) * (1 - smooth(1.75, 2.05, time));
      const grab = game.mode === 'look' ? 1 - posing : smooth(9, 4, game.gap);
      cacho.turn('Spine', RIGHT, -0.12 * grab);
      if (grab > 0.01) {
        cacho.reach('Left', v3(c.x - 0.25, 1.5 + beat, c.z - 0.72), v3(-0.9, -0.6, 0.2), { palm: v3(0.1, -0.35, -1), fingers: v3(0.15, 1, -0.55), amount: grab });
        cacho.reach('Right', v3(c.x + 0.28, 1.42 - beat, c.z - 0.7), v3(0.9, -0.6, 0.2), { palm: v3(-0.1, -0.35, -1), fingers: v3(-0.15, 1, -0.55), amount: grab });
      }
      this.#act(act, time, posing, now);
      cacho.morph('smile', 0.5, dt);
      cacho.morph('open', game.mode === 'look' ? 0.25 + 0.7 * Math.abs(Math.sin(now * 8.5)) : 0.4, dt);
    }
    this.#blink(cacho, now, 1.6);
  }

  // Portada: los dos corriendo, vistos de frente.
  #poseHome(dt, now) {
    this.fill.intensity = 5;
    const { player, cacho } = this;
    const pose = demoPose(now);
    player.root.position.set(0.42, 0.026, 0);
    player.animate(dt, { run: 1, rate: 0.95 });
    player.root.updateMatrixWorld(true);
    const base = player.root.position;
    for (const [name, s] of [['Left', -1], ['Right', 1]]) {
      const catching = pose.mode === 'air' && -pose.to === s ? smooth(0.35, 1, pose.t) : 0;
      player.reach(name, v3(base.x + s * 0.37, 1.2 + catching * 0.07 + Math.sin(now * 9 + s) * 0.008, base.z - 0.43), v3(s * 0.75, -1, 0.35), { palm: UP, fingers: v3(s * 0.22, 0.02, -1) });
    }
    player.turn('Head', UP, Math.sin(now * 1.3) * 0.06 - Math.max(0, Math.sin(now * 1.9)) * 0.6);
    player.morph('open', 0.5, dt);
    this.#blink(player, now, 0);
    const hand = (side) => player.palmPoint(side > 0 ? 'Left' : 'Right', v3()).add(v3(0, 0.055, 0));
    this.soap.visible = true;
    this.soap.scale.setScalar(1.32);
    this.drains.forEach((d) => (d.visible = false));
    if (pose.mode === 'air') {
      const { t } = pose;
      this.soapAt.copy(hand(pose.from)).lerp(hand(pose.to), t);
      this.soapAt.y += 2.6 * t * (1 - t);
      this.soap.rotation.set(t * Math.PI * 2, 0.3 + t * 0.8, t * Math.PI * 2);
    } else {
      this.soapAt.copy(hand(pose.side));
      this.soap.rotation.set(0, 0.3, 0);
    }
    this.soap.position.copy(this.soapAt);
    cacho.root.position.set(-0.5 + Math.sin(now * 1.7) * 0.05, 0.026, mix(6.5, 0.95, 0.72 + Math.sin(now * 0.7) * 0.05));
    cacho.animate(dt, { run: 1, rate: 0.9 });
    cacho.root.updateMatrixWorld(true);
    const root = cacho.root.position;
    const wave = Math.sin(now * 10) * 0.07;
    const show = now % 9;
    const act = ['flex', 'whip', 'crab'][Math.floor(now / 9) % 3];
    const posing = smooth(0, 0.35, show - 3) * (1 - smooth(1.8, 2.2, act === 'whip' ? show - 3 : (show - 3) / 2.2));
    const amount = 1 - posing;
    cacho.turn('Spine', RIGHT, -0.14);
    cacho.reach('Left', v3(root.x - 0.24, 1.52 + wave, root.z - 0.74), v3(-0.9, -0.6, 0.2), { palm: v3(0.1, -0.35, -1), fingers: v3(0.15, 1, -0.55), amount });
    cacho.reach('Right', v3(root.x + 0.3, 1.42 - wave, root.z - 0.7), v3(0.9, -0.6, 0.2), { palm: v3(-0.1, -0.35, -1), fingers: v3(-0.15, 1, -0.55), amount });
    this.#act(act, show - 3, posing, now);
    cacho.morph('open', 0.25 + 0.6 * Math.max(0, Math.sin(now * 7.3)), dt);
    cacho.morph('smile', 0.4, dt);
    this.#blink(cacho, now, 1.6);
    this.fx.party(v3(0.02, 2.2, 0.9), now, dt);
    this.fill.position.set(-1.2, 1.9, -2.4);
  }

  #poseOver(state, dt, now) {
    this.fill.intensity = 5;
    const { player, cacho } = this;
    const reason = state.reason ?? 'drain';
    this.drains.forEach((d) => (d.visible = false));
    this.fx.ring.visible = this.fx.goal.visible = false;
    this.close = 0.3;
    this.lean = 0;
    const side = 0.52;
    player.root.position.set(side, 0.026, 0);
    cacho.root.position.set(-side, 0.026, 0.1);
    if (reason === 'win') cacho.root.position.set(-0.72, 0.026, 1.7);
    if (reason === 'caught') {
      player.root.position.x = 0.2;
      cacho.root.position.set(-0.2, 0.026, 0.16);
    }
    player.root.rotation.z = reason === 'caught' ? 0.1 + Math.sin(now * 6) * 0.015 : 0;
    for (const a of [player, cacho]) {
      a.animate(dt, {});
      a.root.updateMatrixWorld(true);
      const breath = Math.sin(now * 2.1 + (a === cacho ? 1 : 0)) * 0.02;
      a.turn('Spine1', RIGHT, breath);
    }
    this.#blink(player, now, 0);
    this.#blink(cacho, now, 1.6);
    const p = player.root.position;
    const c = cacho.root.position;
    const head = (actor, at, h, w) => {
      actor.reach('Left', v3(at.x - w, h, at.z - 0.02), v3(-1, 0.1, -0.2), { palm: v3(1, -0.3, 0), fingers: v3(0.5, 1, 0.1) });
      actor.reach('Right', v3(at.x + w, h, at.z - 0.02), v3(1, 0.1, -0.2), { palm: v3(-1, -0.3, 0), fingers: v3(-0.5, 1, 0.1) });
    };
    this.soap.visible = reason !== 'drain';
    this.fx.shower.visible = reason === 'win';
    this.fx.shower.position.set(p.x, 0, p.z);
    const bone = (name) => player.bones[name].getWorldPosition(v3());
    for (const m of this.fx.lather) {
      m.visible = reason === 'win';
      const { x, chest } = m.userData;
      if (chest) m.position.copy(bone('Spine1')).add(v3(0.03, 0.02, -0.17));
      else if (x) m.position.copy(bone(x < 0 ? 'LeftArm' : 'RightArm')).add(v3(0, 0.05, 0));
      else m.position.copy(bone('Head')).add(v3(0, 0.16, -0.02));
      m.rotation.x = chest ? -Math.PI / 2 : 0;
    }
    this.soap.scale.setScalar(1.32);
    if (reason === 'win') {
      const rub = now * 5;
      player.reach('Right', v3(p.x - 0.02 + Math.cos(rub) * 0.09, 1.22 + Math.sin(rub) * 0.07, p.z - 0.27), v3(1, -0.7, 0), { palm: v3(0, 0, 1), fingers: v3(-1, 0.25, 0) });
      player.reach('Left', v3(p.x - 0.13, 1.63 + Math.sin(now * 6) * 0.02, p.z - 0.04), v3(-1, 0.1, -0.2), { palm: v3(1, -0.4, 0), fingers: v3(0.6, 1, 0) });
      player.turn('Head', RIGHT, 0.16);
      player.morph('smile', 1, dt);
      player.morph('blink', 1, dt);
      player.morph('open', 0.3 + 0.3 * Math.max(0, Math.sin(now * 4)), dt);
      player.palmPoint('Right', this.soapAt);
      if (this.frames % 3 === 0 && dt) this.fx.burst(v3(p.x, 1.35, p.z - 0.15), 1, { speed: 0.7, size: 0.1 });
      head(cacho, c, 1.74, 0.15);
      cacho.morph('open', 0.8, dt);
      cacho.morph('smile', 0, dt);
    } else if (reason === 'caught') {
      // Abrazo de oso: la cabeza contra el sobaco y esponja en la pelada.
      const rub = now * 8;
      cacho.reach('Right', v3(p.x + 0.27, 1.3 + Math.sin(now * 6) * 0.015, p.z - 0.2), v3(1, 0.5, 0.2), { palm: v3(-0.5, 0, 1), fingers: v3(-0.4, -0.7, -0.5) });
      const scrub = v3(p.x - 0.03 + Math.sin(rub) * 0.07, 1.74 + Math.cos(rub * 2) * 0.012, p.z - 0.13);
      cacho.reach('Left', scrub, v3(-1, 0.1, -0.5), { palm: v3(0, -1, 0.1), fingers: v3(1, 0, 0) });
      cacho.palmPoint('Left', this.sponge.position);
      this.sponge.position.y -= 0.035;
      this.sponge.scale.setScalar(1);
      this.sponge.rotation.set(0, 0.2, Math.sin(rub) * 0.15);
      this.sponge.visible = true;
      if (this.frames % 4 === 0 && dt) this.fx.burst(this.sponge.position, 1, { speed: 0.6, size: 0.07 });
      cacho.morph('smile', 1, dt);
      cacho.morph('open', 0.45 + 0.35 * Math.sin(now * 9), dt);
      cacho.turn('Head', UP, -0.2);
      for (const [name, s] of [['Left', -1], ['Right', 1]]) player.reach(name, v3(p.x + s * 0.32, 0.86 + Math.sin(now * 9 + s) * 0.03, p.z - 0.12), v3(s, 0, 0.6), {});
      player.turn('Head', v3(0, 0, 1), 0.22);
      player.morph('open', 0.75, dt);
      player.morph('blink', 0.8, 1);
      player.morph('smile', 0, dt);
      this.soap.visible = false;
      this.stink.forEach((s, i) => {
        const k = (now * 0.35 + s.userData.phase) % 1;
        s.visible = true;
        s.position.set((p.x + c.x) / 2 + Math.sin(k * 6 + i) * 0.16, 1.4 + k * 0.6, p.z - 0.28);
        s.scale.setScalar(0.16 + k * 0.25);
        s.material.opacity = Math.sin(k * Math.PI) * 0.55;
      });
    } else {
      head(player, p, 1.6, 0.14);
      head(cacho, c, 1.74, 0.15);
      for (const a of [player, cacho]) {
        a.turn('Neck', RIGHT, -0.3);
        a.turn('Head', UP, Math.sin(now * 2.4) * 0.22);
        a.morph('open', 0.8, dt);
        a.morph('smile', 0, dt);
      }
      const d = this.drains[0];
      d.visible = true;
      d.position.set(0, 0, -0.95);
      if (this.frames % 9 === 0 && dt) this.fx.burst(v3(0, 0.05, -0.95), 1, { speed: 0.5, size: 0.07 });
    }
    this.soap.position.copy(this.soapAt);
    this.soap.rotation.set(0, now * 0.8, 0);
    this.fill.position.set(0.3, 1.9, -2.4);
  }

  #camera(state, dt, now) {
    const { camera } = this;
    const wide = this.width > this.height;
    const eye = v3();
    const look = v3();
    let [ox, oy, fov] = [0, 0, wide ? 42 : 58];
    const run = clamp(this.pace / 3);
    if (state.view === 'home') {
      eye.set(Math.sin(now * 0.25) * 0.35, 1.5, -2.75);
      look.set(0, 1.28, 1);
      if (wide) ox = 0.24;
      else oy = 0.235;
      fov = wide ? 46 : 62;
    } else {
      eye.set(Math.sin(now * 0.3) * 0.3, 1.5, -3.55);
      look.set(0, 1.26, 0.5);
      if (wide) ox = 0.24;
      else oy = 0.25;
      fov = wide ? 46 : 60;
    }
    const sway = Math.sin(this.travel * 2.05);
    eye.y += Math.abs(sway) * 0.022 * run;
    eye.x += sway * 0.012 * run + Math.sin(now * 47) * 0.03 * this.shake;
    const k = this.cut ? 1 : Math.min(1, dt * 5);
    this.cut = false;
    this.eye.lerp(eye, k);
    this.look.lerp(look, k);
    this.fov = mix(this.fov ?? fov, fov, k);
    camera.fov = this.fov;
    camera.position.copy(this.eye);
    camera.up.copy(UP);
    camera.lookAt(this.look);
    camera.rotateZ(Math.sin(now * 39) * 0.012 * this.shake);
    camera.setViewOffset(this.width, this.height, ox * this.width, oy * this.height, this.width, this.height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  #render() {
    const { renderer, scene, camera } = this;
    renderer.info.reset();
    this.floor.renderReflection(renderer, scene, camera, this.width * this.ratio, this.height * this.ratio);
    if (this.composer) this.composer.render();
    else renderer.render(scene, camera);
  }
}

// En la portada hacen malabares solos.
function demoPose(now) {
  const n = Math.floor(now / 0.62);
  const t = (now / 0.62) % 1;
  const from = n % 2 ? 1 : -1;
  return t < 0.12 ? { mode: 'held', side: from } : { mode: 'air', from, to: -from, t: (t - 0.12) / 0.88 };
}

function canvasOf(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  return new THREE.CanvasTexture(canvas);
}

const soapTexture = () =>
  canvasOf(256, 128, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 256, 128);
    c.strokeStyle = c.fillStyle = '#555';
    c.lineWidth = 6;
    c.beginPath();
    c.ellipse(128, 64, 100, 44, 0, 0, 7);
    c.stroke();
    c.font = '900 44px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('JABÓN', 128, 67);
  });

const blobTexture = () =>
  canvasOf(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(20,16,12,.55)');
    g.addColorStop(1, 'rgba(20,16,12,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });

// Cada pelo del bigote toma un tono distinto.
function strandTexture() {
  const t = canvasOf(512, 1, (c) => {
    for (let x = 0; x < 512; x++) {
      const v = 90 + Math.random() * 165;
      c.fillStyle = `rgb(${v},${v * 0.9},${v * 0.8})`;
      c.fillRect(x, 0, 1, 1);
    }
  });
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Imagen lista para la placa; en modo liviano, a la mitad.
async function decodeImage(blob, lite) {
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!lite || image.width < 1024) return image;
    const canvas = document.createElement('canvas');
    canvas.width = image.width / 2;
    canvas.height = image.height / 2;
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function hdrTexture({ data, width, height, type }) {
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, type);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.flipY = true;
  t.needsUpdate = true;
  return t;
}

const spongeTexture = () =>
  canvasOf(128, 128, (c) => {
    c.fillStyle = '#fff';
    c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 260; i++) {
      c.fillStyle = `rgba(120,80,10,${0.25 + Math.random() * 0.5})`;
      c.beginPath();
      c.arc(Math.random() * 128, Math.random() * 128, 0.8 + Math.random() * 3.4, 0, 7);
      c.fill();
    }
  });
