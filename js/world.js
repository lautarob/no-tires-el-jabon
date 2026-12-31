// Mundo 3D: junta el vestuario, los personajes, la luz, la cámara y la calidad automática.
import * as THREE from 'three';
import { Corridor } from './world/corridor.js';
import { Floor } from './world/floor.js';
import { Actor, skinTint } from './world/actors.js';
import { Effects } from './world/fx.js';

const SKINS = ['#f6d7c3', '#e8b894', '#cf9468', '#a86b42', '#7a4a2b', '#4a2c1c'];
const TOWELS = ['#2f63d6', '#18a7a0', '#f08a24', '#f2c62e', '#3f9d4a', '#8a4fd0'];
const LEVELS = ['low', 'medium', 'ultra'];
const SETTINGS = {
  low: { ratio: 1, shadow: 0, reflect: 0, crowd: 2, fx: 0.4, bloom: false, inset: 3, aniso: 1 },
  medium: { ratio: 1.5, shadow: 1024, reflect: 0.4, crowd: 4, fx: 0.8, bloom: false, inset: 2, aniso: 4 },
  ultra: { ratio: 2, shadow: 2048, reflect: 0.75, crowd: 6, fx: 1, bloom: true, inset: 1, aniso: 8 },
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

export class World {
  static async create(canvas, options = {}) {
    const world = new World(canvas, options);
    await world.#load(options.onProgress ?? (() => {}));
    return world;
  }

  constructor(canvas, { quality = 'auto', camera = 'back', skin = 1, onQuality = () => {} } = {}) {
    this.canvas = canvas;
    this.onQuality = onQuality;
    this.view = camera;
    this.skin = skin;
    this.quality = quality;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.info.autoReset = false;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#a9c9c8');
    this.scene.fog = new THREE.Fog('#a9c9c8', 5, 27);
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.08, 60);
    this.camera.layers.enable(1); // lo que no aporta en el espejo ni en el reflejo del piso
    this.eye = v3(0, 2.3, 3.2);
    this.look = v3(0, 1.2, -2);
    this.rear = new THREE.PerspectiveCamera(46, 1.7, 0.2, 40);
    this.travel = 0;
    this.last = 0;
    this.frames = 0;
    this.stats = { sum: 0, n: 0, calm: 0, blocked: null };
    this.soapAt = v3(0, 1.3, -0.4);
    this.near = 0;
    this.kick = 0;
    this.shake = 0;
    if (location.hostname === '127.0.0.1') globalThis.world = this; // para probar en la compu
  }

  async #load(onProgress) {
    let done = 0;
    const total = Object.keys(MAPS).length + 4;
    const step = (value) => {
      onProgress(++done / total);
      return value;
    };
    const textures = new THREE.TextureLoader();
    const gltf = new THREE.GLTFLoader().setMeshoptDecoder(THREE.MeshoptDecoder);
    const tex = {};
    const flipped = new Set(['wallA', 'wallA_n', 'wallA_r', 'wallB', 'wallB_n', 'wallB_r', 'floor', 'floor_n', 'floor_r', 'foam', 'terry', 'terry_n']);
    const jobs = Object.entries(MAPS).map(async ([name, color]) => {
      const t = await textures.loadAsync(`assets/tex/${name}.webp`);
      t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.flipY = flipped.has(name); // las de los modelos glTF van sin invertir
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      tex[name] = step(t);
    });
    const model = (name) => gltf.loadAsync(`assets/${name}.glb`).then(step);
    const [hdr, cacho, player, extra] = await Promise.all([new THREE.HDRLoader().loadAsync('assets/locker.hdr').then(step), model('cacho'), model('player'), model('extra'), ...jobs]);
    this.tex = tex;
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromEquirectangular(hdr).texture;
    this.scene.environmentIntensity = 0.62;
    hdr.dispose();
    pmrem.dispose();
    this.#build(cacho, player, extra);
    // Dibuja un cuadro de cada calidad antes de empezar: así los materiales ya están
    // compilados y cambiar de calidad en medio de una canción no la traba.
    this.warming = true;
    const quality = this.quality;
    for (const level of ['ultra', 'medium']) {
      this.quality = level;
      this.#apply(level);
      this.frames = -1;
      this.frame({ view: 'play', now: performance.now() / 1000, speed: 3, closeness: 0.3, combo: 0, pose: demoPose(1), next: { side: 1, until: 0.4 } });
      await new Promise((done) => setTimeout(done, 0));
    }
    this.warming = false;
    this.travel = 0;
    this.stage = null;
    this.setQuality(quality);
    onProgress(1);
  }

  #build(cacho, player, extra) {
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
    this.setSkin(this.skin);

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

    // Espejo retrovisor
    this.insetTarget = new THREE.WebGLRenderTarget(320, 188, { type: THREE.HalfFloatType, samples: 2 });
    this.insetScene = new THREE.Scene();
    this.insetCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.PlaneGeometry(2, 2);
    quad.attributes.uv.array.forEach((u, i, list) => i % 2 === 0 && (list[i] = 1 - u));
    this.insetScene.add(new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ map: this.insetTarget.texture, depthTest: false })));
    this.insetBox = document.getElementById('mirror');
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

  // Baja o sube la calidad según los cuadros por segundo reales.
  #measure(raw) {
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
    } else if (ms < 17.6 && i < 2 && s.blocked !== LEVELS[i + 1] && ++s.calm >= 4) {
      s.calm = 0;
      this.#apply(LEVELS[i + 1]);
    }
  }

  setCamera(view) {
    this.view = view;
    this.cut = true;
  }

  setSkin(index) {
    this.skin = index;
    this.player?.setTint(skinTint(SKINS[index] ?? SKINS[1]));
  }

  // ---------- Eventos del juego ----------
  event(e) {
    if (e.type === 'judge' && e.kind !== 'miss') {
      this.kick = 1;
      this.fx.burst(this.soapAt, e.kind === 'perfect' ? 12 : 6, { speed: 1.1, size: 0.055, color: e.kind === 'perfect' ? '#ffd9ec' : '#ffffff' });
    } else if (e.type === 'slip') {
      this.shake = 1;
      this.fx.burst(this.soapAt, 10, { speed: 1.5, size: 0.07 });
    } else if (e.type === 'grab') {
      this.fx.burst(this.soapAt, 16, { speed: 1.8, size: 0.08, color: '#d8f7ff' });
    } else if (e.type === 'combo') {
      this.fx.burst(v3(0, 1.5, -0.6), 26, { speed: 2.4, size: 0.11 });
    } else if (e.type === 'drain') {
      this.shake = 1;
      this.fx.burst(this.soapAt, 18, { speed: 1.3, size: 0.06, color: '#cfe9ef' });
    }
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
    this.insetRect = null;
  }

  frame(state) {
    const now = state.now;
    const raw = now - this.last;
    this.last = now;
    const dt = clamp(raw, 0, 0.05);
    this.#measure(raw);
    this.#resize();
    this.frames++;
    const step = state.paused ? 0 : dt;
    if (state.view !== this.stage) {
      this.stage = state.view;
      this.cut = true;
      this.since = now;
    }
    const speed = state.view === 'play' ? state.speed || 0 : state.view === 'home' ? 2.9 : 0;
    this.pace = mix(this.pace ?? speed, speed, Math.min(1, dt * 6));
    const moved = this.pace * step;
    this.travel += moved;
    this.kick = Math.max(0, this.kick - dt * 6);
    this.shake = Math.max(0, this.shake - dt * 2.6);

    this.corridor.update(this.travel);
    this.floor.update(this.travel, now);
    this.fx.update(step, now, moved, this.travel);
    this.key.intensity = 2.1 + 0.5 * Math.cos((this.travel / 6) * Math.PI * 2);

    if (state.view !== 'over') [this.fx.shower, ...this.fx.lather].forEach((o) => (o.visible = false));
    if (state.view === 'over') this.#poseOver(state, step, now);
    else this.#poseRun(state, step, now);
    this.#crowd(step, moved, state);
    this.#camera(state, dt, now);
    this.blobs[0].position.set(this.player.root.position.x, 0.012, this.player.root.position.z);
    this.blobs[1].position.set(this.cacho.root.position.x, 0.012, this.cacho.root.position.z);
    this.#render(state);
  }

  #crowd(dt, moved, state) {
    this.crowd.forEach((a, i) => {
      if (!a.root.visible && i >= this.settings.crowd) return;
      a.root.position.z += moved - 1.25 * dt;
      if (a.root.position.z > 5) a.root.position.z -= 27 + i;
      if (a.root.position.z < -30) a.root.position.z += 27;
      a.root.visible = i < this.settings.crowd && !(state.view !== 'play' && Math.abs(a.root.position.z) < 3.5);
      if (a.root.visible) a.animate(dt, { walk: 1, rate: 1.05 });
    });
  }

  #blink(actor, now, seed) {
    const t = (now + seed) % 3.7;
    actor.morph('blink', t < 0.13 ? Math.sin((t / 0.13) * Math.PI) : 0, 1);
  }

  #poseRun(state, dt, now) {
    const { player, cacho } = this;
    const front = state.view === 'home' || this.view === 'front';
    const m = front ? -1 : 1; // izquierda de la pantalla en el mundo
    const pose = state.view === 'home' ? demoPose(now) : (state.pose ?? { mode: 'held', side: -1 });
    const onFloor = pose.mode === 'floor' || pose.mode === 'drain';
    const run = clamp(this.pace / 2.2, 0, 1);

    player.root.position.set(front && state.view === 'home' ? 0.42 : 0, 0.026, 0);
    player.animate(dt, { run, rate: clamp(this.pace / 3.1, 0.5, 1.5) });
    player.root.updateMatrixWorld(true);
    this.lean = mix(this.lean ?? 0, onFloor ? 1 : 0, Math.min(1, dt * 7));
    if (this.lean > 0.01) {
      player.turn('LowerBack', RIGHT, -0.34 * this.lean);
      player.turn('Spine1', RIGHT, -0.3 * this.lean);
    }
    const base = player.root.position;
    const bounce = this.kick * 0.05;
    const targetSide = onFloor ? pose.side * m : null;
    for (const [name, s] of [['Left', -1], ['Right', 1]]) {
      const catching = pose.mode === 'air' && pose.to * m === s ? smooth(0.35, 1, pose.t) : 0;
      const tossing = pose.mode === 'air' && pose.from * m === s ? Math.sin(clamp(pose.t / 0.3) * Math.PI) : 0;
      const up = v3(base.x + s * 0.37, 1.2 + catching * 0.07 + tossing * 0.1 - bounce + Math.sin(now * 9 + s) * 0.008, base.z - 0.43);
      const goal = up;
      let palm = UP;
      if (this.lean > 0.01) {
        const floorGoal = targetSide === s ? v3(this.soapAt.x, 0.55, this.soapAt.z + 0.6) : v3(base.x + s * 0.5, 0.95, base.z - 0.45);
        goal.lerp(floorGoal, this.lean);
        palm = v3(0, 1, 0).lerp(v3(0, -1, -0.4), this.lean).normalize();
      }
      player.reach(name, goal, v3(s * 0.75, -1, 0.35), { palm, fingers: v3(s * 0.22, 0.02, -1) });
    }
    player.turn('Neck', RIGHT, 0.08 - this.lean * 0.1);
    player.turn('Head', UP, Math.sin(now * 1.3) * 0.06 - (this.near > 0.5 ? Math.max(0, Math.sin(now * 1.9)) * 0.7 : 0));
    player.morph('open', onFloor || state.closeness > 0.72 ? 0.85 : 0, dt);
    player.morph('smile', !onFloor && state.combo >= 10 ? 0.9 : 0, dt);
    this.#blink(player, now, 0);

    // Jabón
    const left = player.palmPoint('Left', v3());
    const right = player.palmPoint('Right', v3());
    left.y += 0.055;
    right.y += 0.055;
    const hand = (side) => (side * m < 0 ? left : right);
    this.drains.forEach((d) => (d.visible = false));
    this.soap.visible = true;
    this.soap.scale.setScalar(1.32);
    if (pose.mode === 'air') {
      const t = pose.t;
      const height = pose.from === pose.to ? 0.62 : 0.66;
      this.soapAt.copy(hand(pose.from)).lerp(hand(pose.to), t);
      this.soapAt.y += 4 * height * t * (1 - t);
      this.soap.rotation.set(t * Math.PI * 2, 0.3 + t * 0.8, t * Math.PI * 2 * (pose.to > pose.from ? -1 : 1));
    } else if (pose.mode === 'held') {
      this.soapAt.copy(hand(pose.side));
      this.soap.rotation.set(0, 0.3, Math.sin(now * 6) * 0.06);
    } else {
      const s = (pose.side ?? this.floorSide ?? 1) * m;
      this.floorSide = pose.side ?? this.floorSide;
      const drain = this.drains[s < 0 ? 0 : 1];
      drain.visible = true;
      drain.position.set(s * 0.62, 0, front ? -1.15 : -2.5);
      const from = front ? -0.35 : -1.25;
      const t = pose.mode === 'drain' ? 1 : pose.t;
      const goal = v3(s * (0.5 + 0.12 * t) + Math.sin(now * 5) * 0.07 * (1 - t), 0.045, mix(from, drain.position.z, t));
      if (pose.mode === 'drain') {
        this.soap.scale.setScalar(1.32 * (1 - smooth(0.1, 0.8, pose.t)));
        goal.y -= pose.t * 0.1;
        this.soapAt.copy(goal);
      } else this.soapAt.lerp(goal, Math.min(1, dt * 11));
      this.soap.rotation.set(0, now * (4 + t * 9), 0);
      if (this.frames % 5 === 0 && dt) this.fx.burst(this.soapAt, 1, { speed: 0.5, size: 0.05 });
    }
    this.soap.position.copy(this.soapAt);

    // Anillo que se cierra sobre la mano justo cuando llega
    const next = state.next;
    const show = state.view === 'play' && next && !onFloor && next.until < 0.95;
    this.fx.ring.visible = this.fx.goal.visible = Boolean(show) || (state.view === 'play' && onFloor);
    if (show) {
      const at = hand(next.side);
      const near = clamp(next.until / 0.95);
      this.fx.ring.position.copy(at);
      this.fx.goal.position.copy(at);
      this.fx.goal.scale.setScalar(0.3);
      this.fx.ring.scale.setScalar(0.3 + near * 0.75);
      this.fx.ring.material.opacity = (1 - near) ** 0.6;
      this.fx.ring.material.color.set(next.until < 0.12 ? '#7dffda' : '#ff8cc3');
    } else if (this.fx.ring.visible) {
      this.fx.ring.position.copy(this.soapAt);
      this.fx.goal.position.copy(this.soapAt);
      this.fx.goal.scale.setScalar(0.42);
      this.fx.ring.scale.setScalar(0.42 + 0.14 * Math.abs(Math.sin(now * 7)));
      this.fx.ring.material.opacity = 1;
      this.fx.ring.material.color.set('#ff5a9f');
    }

    // Cacho
    const c = state.view === 'home' ? 0.72 + Math.sin(now * 0.7) * 0.05 : clamp(state.closeness ?? 0);
    this.close = mix(this.close ?? c, c, Math.min(1, dt * 3));
    const k = this.close;
    this.near = smooth(0.5, 0.78, k);
    const z = front ? mix(6.5, 0.95, k) : k < 0.6 ? mix(8.5, 3.6, k / 0.6) : mix(3.6, 0.85, (k - 0.6) / 0.4);
    const x = state.view === 'home' ? -0.5 : front ? -0.62 : 0.68;
    cacho.root.position.set(x + Math.sin(now * 1.7) * 0.05, 0.026, z);
    cacho.animate(dt, { run: Math.max(0.55, run), rate: clamp(this.pace / 3.4, 0.55, 1.5) });
    cacho.root.updateMatrixWorld(true);
    const grab = smooth(0.42, 0.72, k);
    if (grab > 0.01) {
      const root = cacho.root.position;
      cacho.turn('Spine', RIGHT, -0.14 * grab);
      const wave = Math.sin(now * 10) * 0.07;
      cacho.reach('Left', v3(root.x - 0.24, 1.52 + wave, root.z - 0.74), v3(-0.9, -0.6, 0.2), { palm: v3(0.1, -0.35, -1), fingers: v3(0.15, 1, -0.55), amount: grab });
      cacho.reach('Right', v3(root.x + 0.3, 1.42 - wave, root.z - 0.7), v3(0.9, -0.6, 0.2), { palm: v3(-0.1, -0.35, -1), fingers: v3(-0.15, 1, -0.55), amount: grab });
    }
    cacho.morph('open', 0.25 + 0.6 * Math.max(0, Math.sin(now * 7.3)) * grab, dt);
    cacho.morph('smile', 0.4, dt);
    this.#blink(cacho, now, 1.6);
    this.fill.position.set(-1.2, 1.9, front ? -2.4 : 1.4);
  }

  #poseOver(state, dt, now) {
    const { player, cacho } = this;
    const reason = state.reason ?? 'drain';
    this.drains.forEach((d) => (d.visible = false));
    this.fx.ring.visible = this.fx.goal.visible = false;
    this.near = 0;
    this.close = 0.3;
    this.lean = 0;
    const side = 0.52;
    player.root.position.set(side, 0.026, 0);
    cacho.root.position.set(-side, 0.026, 0.1);
    if (reason === 'win') cacho.root.position.set(-0.72, 0.026, 1.7);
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
      cacho.reach('Right', v3(c.x + 0.33, 1.9 + Math.sin(now * 5) * 0.03, c.z - 0.24), v3(1, -0.2, -0.1), { palm: UP, fingers: v3(0.3, 0.1, -1) });
      cacho.reach('Left', v3(c.x - 0.36, 1.86, c.z - 0.12), v3(-1, -0.15, 0), { palm: v3(1, 0, 0), fingers: v3(0.3, 1, 0) });
      cacho.morph('smile', 1, dt);
      cacho.morph('open', 0.55 + 0.35 * Math.sin(now * 9), dt);
      cacho.turn('Head', UP, -0.25);
      cacho.palmPoint('Right', this.soapAt);
      this.soapAt.y += 0.05;
      head(player, p, 1.6, 0.14);
      player.turn('Head', UP, 0.4);
      player.morph('open', 0.9, dt);
      player.morph('smile', 0, dt);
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
    } else if (state.view === 'over') {
      eye.set(Math.sin(now * 0.3) * 0.3, 1.5, -3.55);
      look.set(0, 1.26, 0.5);
      if (wide) ox = 0.24;
      else oy = 0.25;
      fov = wide ? 46 : 60;
    } else if (this.view === 'front') {
      eye.set(0.12, 1.75 - this.lean * 0.1, -3.05 - this.lean * 0.9);
      look.set(-0.06, 1.12 - this.lean * 0.3, 0.6);
      oy = wide ? 0 : -0.05;
    } else {
      eye.set(-0.35 * this.near, 2.28 + this.near * 0.25, 2.55 + this.near * 2.1);
      look.set(0.24 * this.near, 1.18 - this.lean * 0.45, -1.4 - this.lean * 0.3);
      oy = wide ? -0.03 : -0.07;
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
    camera.lookAt(this.look);
    camera.rotateZ(Math.sin(now * 39) * 0.012 * this.shake);
    camera.setViewOffset(this.width, this.height, ox * this.width, oy * this.height, this.width, this.height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  #render(state) {
    const { renderer, scene, camera } = this;
    renderer.info.reset();
    const inset = state.view === 'play' && (this.view === 'back' || this.warming) && this.insetBox;
    if (inset && this.frames % this.settings.inset === 0) {
      this.rear.position.set(0.05, 1.95, 0.55);
      this.rear.lookAt(0.62, 1.32, 4);
      const ring = this.fx.ring.visible;
      this.fx.ring.visible = this.fx.goal.visible = false;
      const reflect = this.floor.uniforms.reflectOn.value;
      this.floor.uniforms.reflectOn.value = 0;
      renderer.setRenderTarget(this.insetTarget);
      renderer.clear();
      renderer.render(scene, this.rear);
      renderer.setRenderTarget(null);
      this.floor.uniforms.reflectOn.value = reflect;
      this.fx.ring.visible = this.fx.goal.visible = ring;
    }
    this.floor.renderReflection(renderer, scene, camera, this.width * this.ratio, this.height * this.ratio);
    if (this.composer) this.composer.render();
    else renderer.render(scene, camera);
    if (this.insetBox) this.insetBox.hidden = !inset;
    if (inset) {
      this.insetRect ??= this.insetBox.getBoundingClientRect();
      const r = this.insetRect;
      if (r.width > 4) {
        const y = this.height - r.bottom;
        renderer.autoClear = false;
        renderer.setScissorTest(true);
        renderer.setViewport(r.left, y, r.width, r.height);
        renderer.setScissor(r.left, y, r.width, r.height);
        renderer.render(this.insetScene, this.insetCamera);
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, this.width, this.height);
        renderer.autoClear = true;
      } else this.insetRect = null;
    } else this.insetRect = null;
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
