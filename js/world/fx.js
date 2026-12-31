// Vapor, agua de las duchas, espuma, pompas y chispas del jabón.
import * as THREE from 'three';
import { SEGMENT } from './corridor.js';

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const puff = () =>
  canvasTexture(256, 256, (c) => {
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * 6.3;
      const d = Math.random() ** 0.8 * 70;
      const r = 28 + Math.random() * 42;
      const [x, y] = [128 + Math.cos(a) * d, 128 + Math.sin(a) * d];
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,.085)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, 256, 256);
    }
  });

const bubbleSprite = () =>
  canvasTexture(96, 96, (c) => {
    const g = c.createRadialGradient(48, 48, 22, 48, 48, 46);
    g.addColorStop(0, 'rgba(255,255,255,.05)');
    g.addColorStop(0.82, 'rgba(215,240,255,.28)');
    g.addColorStop(0.95, 'rgba(255,225,245,.85)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 96, 96);
    c.fillStyle = 'rgba(255,255,255,.95)';
    c.beginPath();
    c.ellipse(34, 31, 8, 5, -0.7, 0, 7);
    c.fill();
  });

const waterTexture = () => {
  const t = canvasTexture(128, 256, (c) => {
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * 128;
      const y = Math.random() * 256;
      const h = 30 + Math.random() * 90;
      for (const o of [-256, 0, 256]) {
        const g = c.createLinearGradient(0, y + o, 0, y + h + o);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.6, `rgba(255,255,255,${0.25 + Math.random() * 0.6})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g;
        c.fillRect(x, y + o, 0.7 + Math.random() * 1.2, h);
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

const ringTexture = () =>
  canvasTexture(256, 256, (c) => {
    c.lineWidth = 12;
    c.strokeStyle = '#fff';
    c.shadowColor = '#fff';
    c.shadowBlur = 12;
    c.beginPath();
    c.arc(128, 128, 108, 0, 7);
    c.stroke();
  });

const rand = (a, b) => a + Math.random() * (b - a);

export class Effects {
  constructor(scene, tex) {
    this.scene = scene;
    this.dummy = new THREE.Object3D();
    // Vapor
    const steam = puff();
    this.steam = Array.from({ length: 16 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: steam, transparent: true, opacity: 0.2, depthWrite: false, color: '#eaf6f4', rotation: Math.random() * 6 }));
      s.position.set(rand(-1.9, 1.9), rand(0.2, 2.5), rand(-26, 1));
      s.scale.setScalar(rand(1.8, 3.6));
      s.userData = { vx: rand(-0.06, 0.06), vy: rand(0.04, 0.14), spin: rand(-0.07, 0.07), base: rand(0.07, 0.2) };
      scene.add(s);
      return s;
    });
    // Agua que cae de las duchas: láminas cruzadas, tres por tramo
    this.water = waterTexture();
    this.water.repeat.set(1, 1.4);
    const plane = new THREE.PlaneGeometry(0.3, 2.1);
    const cross = THREE.mergeGeometries([plane, plane.clone().rotateY(Math.PI / 2)]);
    this.streams = new THREE.InstancedMesh(cross, new THREE.MeshBasicMaterial({ map: this.water, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, color: '#e6f6ff' }), 30);
    // Ducha del final feliz
    this.shower = new THREE.Group();
    const rain = new THREE.Mesh(cross.clone().scale(1.5, 1, 1.5), this.streams.material);
    rain.position.set(0, 1.12, 0.05);
    const chrome = new THREE.MeshStandardMaterial({ color: '#e4e9ec', metalness: 1, roughness: 0.14 });
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.17, 0.05, 28), chrome);
    rose.position.set(0, 2.2, 0.05);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.8, 10), chrome);
    pipe.position.set(0, 2.62, 0.05);
    this.shower.add(rain, rose, pipe);
    this.shower.visible = false;
    scene.add(this.shower);
    this.streams.frustumCulled = false;
    scene.add(this.streams);
    // Montones de espuma: muchas burbujas pegadas
    const blobs = [];
    const ball = new THREE.IcosahedronGeometry(1, 1);
    for (let i = 0; i < 24; i++) {
      const a = rand(0, 6.3);
      const d = Math.random() ** 0.7;
      const r = rand(0.045, 0.115) * (1.25 - d * 0.7);
      const g = ball.clone().scale(r, r * rand(0.8, 1), r).translate(Math.cos(a) * d * 0.3, (1 - d * d) * rand(0.02, 0.15), Math.sin(a) * d * 0.42);
      blobs.push(g);
    }
    const heap = THREE.mergeGeometries(blobs);
    this.foam = new THREE.InstancedMesh(heap, new THREE.MeshStandardMaterial({ color: '#f4fbfd', roughness: 0.42, envMapIntensity: 1.1 }), 34);
    this.foam.frustumCulled = false;
    this.foam.receiveShadow = true;
    this.heaps = Array.from({ length: 34 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * rand(1.45, 2.05), z: (i / 34) * 54, s: rand(0.55, 1.5), r: rand(0, 6) }));
    scene.add(this.foam);
    // El montón que se pisa y hace saltar el jabón
    this.trap = new THREE.Mesh(heap, this.foam.material);
    this.trap.visible = false;
    this.trap.receiveShadow = true;
    scene.add(this.trap);
    // Espuma sobre el cuerpo del jugador en la ducha
    this.lather = [[0, 0, 0.42], [-1, 0, 0.36], [1, 0, 0.36], [0, 1, 0.4]].map(([x, chest, k]) => {
      const m = new THREE.Mesh(heap, this.foam.material);
      m.scale.setScalar(k);
      m.userData = { x, chest };
      m.visible = false;
      scene.add(m);
      return m;
    });
    // Pompas y chispas
    const sprite = bubbleSprite();
    this.pool = Array.from({ length: 90 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sprite, transparent: true, depthWrite: false }));
      s.visible = false;
      s.userData = { life: 0 };
      scene.add(s);
      return s;
    });
    this.float = 0;
    // Anillo que marca el momento
    this.ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(), transparent: true, depthTest: false, depthWrite: false }));
    this.ring.renderOrder = 10;
    this.goal = this.ring.clone();
    this.goal.material = this.ring.material.clone();
    this.goal.material.opacity = 0.45;
    scene.add(this.ring, this.goal);
    // Bola de espejos de la portada y sus reflejos en las paredes
    const mirrors = new THREE.SphereGeometry(0.27, 26, 16).toNonIndexed();
    mirrors.computeVertexNormals();
    this.ball = new THREE.Group();
    this.ball.add(
      new THREE.Mesh(mirrors, new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 1, roughness: 0.06, envMapIntensity: 2.6, flatShading: true })),
      new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.2, 6).translate(0, 0.85, 0), chrome),
    );
    this.ball.visible = false;
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.075, 14), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 120);
    this.dots.frustumCulled = false;
    this.dots.visible = false;
    const tints = ['#ff5ab4', '#ffd23f', '#5ae0ff', '#b98cff', '#ffffff', '#7dffb0'];
    this.rays = Array.from({ length: 120 }, (_, i) => {
      this.dots.setColorAt(i, new THREE.Color(tints[i % tints.length]));
      const y = 1 - ((i + 0.5) / 120) * 2;
      const a = i * 2.39996;
      const r = Math.sqrt(1 - y * y);
      return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    });
    scene.add(this.ball, this.dots);
    this.density = 1;
    for (const o of [...this.steam, ...this.pool, this.foam]) o.layers.set(1);
  }

  /** Gira la bola y proyecta cada rayo sobre piso, techo y paredes. */
  party(at, now, step) {
    this.ball.visible = this.dots.visible = true;
    this.ball.position.copy(at);
    this.ball.rotation.y = now * 0.5;
    const { dummy } = this;
    const UP = new THREE.Vector3(0, 1, 0);
    this.rays.forEach((ray, i) => {
      const d = ray.clone().applyAxisAngle(UP, now * 0.22);
      const tx = (d.x > 0 ? 1.93 - at.x : -1.93 - at.x) / d.x;
      const ty = (d.y > 0 ? 2.86 - at.y : 0.03 - at.y) / d.y;
      const t = Math.min(tx, ty);
      dummy.position.copy(at).addScaledVector(d, t);
      dummy.rotation.set(ty < tx ? (d.y > 0 ? Math.PI / 2 : -Math.PI / 2) : 0, ty < tx ? 0 : d.x > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
      dummy.scale.setScalar(t > 7 ? 0.0001 : (0.7 + (i % 5) * 0.16) * (0.8 + 0.3 * Math.sin(now * 5 + i)));
      dummy.updateMatrix();
      this.dots.setMatrixAt(i, dummy.matrix);
    });
    this.dots.instanceMatrix.needsUpdate = true;
    if (step && Math.random() < 0.12) this.burst(new THREE.Vector3(rand(-1.2, 1.2), rand(1.2, 2.3), rand(-0.9, 0.4)), 1, { speed: 0.15, size: 0.09, color: ['#ffd23f', '#ff9bd2', '#a9f3ff'][Math.floor(Math.random() * 3)] });
  }

  setDensity(d) {
    this.density = d;
    this.foam.count = Math.round(34 * d);
    this.steam.forEach((s, i) => (s.visible = i < 16 * d));
  }

  burst(at, count, { speed = 1.6, size = 0.07, color = '#ffffff', up = 1 } = {}) {
    for (let i = 0; i < count * (0.4 + this.density * 0.6); i++) {
      const s = this.pool.find((p) => p.userData.life <= 0);
      if (!s) return;
      s.position.copy(at);
      s.userData = { life: rand(0.5, 1.1), v: new THREE.Vector3(rand(-1, 1) * speed, rand(0.2, 1) * speed * up, rand(-1, 1) * speed), g: 2.2, size: size * rand(0.4, 1.5) };
      s.material.color.set(color);
      s.visible = true;
    }
  }

  update(dt, clock, moved, travel) {
    for (const s of this.steam) {
      const u = s.userData;
      s.position.x += u.vx * dt;
      s.position.y += u.vy * dt;
      s.position.z += moved;
      s.material.rotation += u.spin * dt;
      if (s.position.z > 1.2) s.position.set(rand(-1.9, 1.9), rand(0.2, 1.8), rand(-28, -22));
      if (s.position.y > 3.2) s.position.y = 0;
      s.material.opacity = u.base * Math.min(1, Math.max(0, 0.5 - s.position.z) / 4);
    }
    this.water.offset.y += dt * 2.6;
    let n = 0;
    const span = SEGMENT * 2;
    const offset = ((travel % span) + span) % span;
    for (let i = 0; i < 10; i++) {
      const z0 = 18 + offset - i * SEGMENT;
      const side = i % 2 ? -1 : 1; // las duchas van enfrente de los lockers
      for (let k = 0; k < 3; k++) {
        const w = (SEGMENT - 0.9) / 3;
        this.dummy.position.set(side * 1.84, 1.1, z0 - SEGMENT / 2 + 0.5 + (k + 0.5) * w);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar((i + k) % 3 === 1 ? 0.0001 : 1);
        this.dummy.updateMatrix();
        this.streams.setMatrixAt(n++, this.dummy.matrix);
      }
    }
    this.streams.instanceMatrix.needsUpdate = true;
    this.heaps.forEach((h, i) => {
      this.dummy.position.set(h.x, 0, ((((h.z + travel) % 54) + 54) % 54) - 36);
      this.dummy.rotation.set(0, h.r, 0);
      this.dummy.scale.setScalar(h.s);
      this.dummy.updateMatrix();
      this.foam.setMatrixAt(i, this.dummy.matrix);
    });
    this.foam.instanceMatrix.needsUpdate = true;
    // Pompas sueltas en el aire
    this.float -= dt;
    if (this.float < 0) {
      this.float = 0.35 / this.density;
      const s = this.pool.find((p) => p.userData.life <= 0);
      if (s) {
        s.position.set(rand(-1.8, 1.8), rand(0.1, 1.2), rand(-9, -1.4));
        s.userData = { life: rand(3, 6), v: new THREE.Vector3(rand(-0.1, 0.1), rand(0.12, 0.35), 0), g: 0, size: rand(0.03, 0.1) };
        s.material.color.set('#ffffff');
        s.visible = true;
      }
    }
    for (const s of this.pool) {
      const u = s.userData;
      if (u.life <= 0) continue;
      u.life -= dt;
      u.v.y -= u.g * dt;
      s.position.addScaledVector(u.v, dt);
      s.position.z += u.g ? moved * 0.3 : moved;
      s.scale.setScalar(u.size * (1 + 0.1 * Math.sin(clock * 9 + s.id)));
      s.material.opacity = Math.min(1, u.life * 3);
      if (u.life <= 0 || s.position.y < 0) {
        u.life = 0;
        s.visible = false;
      }
    }
  }
}
