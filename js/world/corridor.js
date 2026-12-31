// El vestuario: tramos de 6 metros que se repiten y se mueven hacia la cámara.
import * as THREE from 'three';

export const SEGMENT = 6;
export const COUNT = 9;
const HALF = 2.25; // medio ancho del pasillo
const HEIGHT = 3;

// Junta cajas y piezas sueltas en una sola geometría por material.
class Builder {
  constructor() {
    this.parts = {};
  }

  add(material, geometry, x, y, z, { rx = 0, ry = 0, rz = 0, uv = 0 } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    if (uv) {
      const p = g.attributes.position;
      const n = g.attributes.normal;
      const t = g.attributes.uv;
      for (let i = 0; i < p.count; i++) {
        const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
        if (ay > ax && ay > az) t.setXY(i, p.getX(i) * uv, p.getZ(i) * uv);
        else if (ax > az) t.setXY(i, p.getZ(i) * uv, p.getY(i) * uv);
        else t.setXY(i, p.getX(i) * uv, p.getY(i) * uv);
      }
    }
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    (this.parts[material] ??= []).push(g);
    return this;
  }

  box(material, w, h, d, x, y, z, options) {
    return this.add(material, new THREE.BoxGeometry(w, h, d), x, y, z, options);
  }

  build() {
    return Object.fromEntries(Object.entries(this.parts).map(([k, list]) => [k, THREE.mergeGeometries(list)]));
  }
}

function lockers(b, side, from, to) {
  const depth = 0.45;
  const x = side * (HALF - depth / 2);
  const length = to - from;
  const face = side * (HALF - depth);
  const out = -side;
  b.box('lockerBody', depth, 1.86, length, x, 1.05, (from + to) / 2);
  b.box('dark', depth - 0.06, 0.12, length, x, 0.06, (from + to) / 2);
  const cols = Math.round(length / 0.4);
  const w = length / cols;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < 3; r++) {
      const z = from + w * (c + 0.5);
      const y = 0.45 + r * 0.61;
      b.box('locker', 0.02, 0.58, w - 0.025, face + out * 0.012, y, z);
      for (let v = 0; v < 3; v++) b.box('dark', 0.004, 0.011, w * 0.45, face + out * 0.0235, y + 0.2 - v * 0.028, z);
      b.box('chrome', 0.018, 0.09, 0.022, face + out * 0.03, y - 0.02, z + w * 0.34);
      b.box('plate', 0.004, 0.035, 0.09, face + out * 0.0235, y + 0.085, z);
    }
  }
}

function showers(b, side, from, to) {
  const wall = side * HALF;
  const inward = -side;
  const stalls = 3;
  const w = (to - from) / stalls;
  for (let i = 0; i <= stalls; i++) {
    b.box('wallB', 0.62, 1.95, 0.09, wall + inward * 0.31, 0.975, from + i * w, { uv: 0.55 });
    b.box('steel', 0.64, 0.03, 0.11, wall + inward * 0.31, 1.965, from + i * w);
  }
  b.box('chrome', 0.035, 0.035, to - from, wall + inward * 0.05, 2.22, (from + to) / 2);
  for (let i = 0; i < stalls; i++) {
    const z = from + (i + 0.5) * w;
    b.add('chrome', new THREE.CylinderGeometry(0.014, 0.014, 0.34, 8), wall + inward * 0.2, 2.26, z, { rz: Math.PI / 2 - inward * 0.18 });
    b.add('chrome', new THREE.CylinderGeometry(0.03, 0.095, 0.06, 20), wall + inward * 0.38, 2.2, z, { rz: inward * 0.3 });
    b.add('chrome', new THREE.CylinderGeometry(0.014, 0.014, 1.05, 8), wall + inward * 0.04, 1.68, z);
    b.add('chrome', new THREE.CylinderGeometry(0.045, 0.045, 0.05, 16), wall + inward * 0.04, 1.14, z, { rz: Math.PI / 2 });
    b.add('chrome', new THREE.TorusGeometry(0.045, 0.012, 8, 16), wall + inward * 0.085, 1.14, z, { ry: Math.PI / 2 });
  }
}

function bench(b, side, from, to) {
  const x = side * (HALF - 0.78);
  for (const o of [-0.1, 0, 0.1]) b.box('wood', 0.085, 0.035, to - from, x + o, 0.45, (from + to) / 2);
  for (const z of [from + 0.3, to - 0.3]) {
    b.box('steel', 0.28, 0.03, 0.04, x, 0.415, z);
    for (const o of [-0.11, 0.11]) b.box('steel', 0.035, 0.4, 0.035, x + o, 0.2, z);
  }
}

function hooks(b, side, z0) {
  const wall = side * HALF;
  b.box('wood', 0.03, 0.12, 1.5, wall - side * 0.015, 1.72, z0);
  for (let i = 0; i < 5; i++) b.add('chrome', new THREE.TorusGeometry(0.03, 0.008, 6, 12, Math.PI), wall - side * 0.05, 1.7, z0 - 0.6 + i * 0.3, { rx: Math.PI, ry: 0 });
}

function segment(kind) {
  const b = new Builder();
  const L = SEGMENT;
  for (const s of [-1, 1]) {
    b.box('wallA', 0.12, 1.32, L, s * (HALF + 0.06), 0.66, 0, { uv: 0.62 });
    b.box('trim', 0.14, 0.05, L, s * (HALF + 0.055), 1.345, 0);
    b.box('wallB', 0.12, HEIGHT - 1.37, L, s * (HALF + 0.06), 1.37 + (HEIGHT - 1.37) / 2, 0, { uv: 0.55 });
    b.box('trim', 0.05, 0.1, L, s * (HALF - 0.02), 0.05, 0);
    // pilar entre tramos
    b.box('wallB', 0.32, HEIGHT, 0.42, s * (HALF - 0.1), HEIGHT / 2, -L / 2, { uv: 0.55 });
  }
  b.box('ceiling', HALF * 2 + 0.3, 0.1, L, 0, HEIGHT + 0.05, 0);
  for (let i = 0; i < 5; i++) b.box('grid', HALF * 2, 0.02, 0.03, 0, HEIGHT - 0.005, -L / 2 + (i * L) / 5);
  for (const x of [-1.1, 0, 1.1]) b.box('grid', 0.03, 0.02, L, x, HEIGHT - 0.004, 0);
  b.box('grid', 0.72, 0.05, 1.5, 0, HEIGHT - 0.03, 0);
  b.box('lamp', 0.6, 0.03, 1.36, 0, HEIGHT - 0.05, 0);
  // caños
  for (const [x, r] of [[-1.75, 0.05], [-1.6, 0.032], [1.8, 0.06]]) b.add('pipe', new THREE.CylinderGeometry(r, r, L, 12), x, HEIGHT - 0.16, 0, { rx: Math.PI / 2 });
  const a = kind ? 1 : -1;
  lockers(b, a, -L / 2 + 0.3, 0.9);
  bench(b, a, -L / 2 + 0.7, 0.4);
  hooks(b, a, 1.95);
  showers(b, -a, -L / 2 + 0.5, L / 2 - 0.4);
  // rejilla larga del desagüe
  b.box('dark', 0.16, 0.006, L, -a * 1.5, 0.004, 0);
  for (let i = 0; i < 40; i++) b.box('steel', 0.15, 0.008, 0.045, -a * 1.5, 0.006, -L / 2 + 0.075 + i * 0.15);
  return b.build();
}

function lampMaterial() {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(5.2, 5.4, 5.1) });
}

export class Corridor {
  constructor(tex) {
    this.group = new THREE.Group();
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const tile = (k, o = {}) => std({ map: tex[k], normalMap: tex[`${k}_n`], roughnessMap: tex[`${k}_r`], roughness: 0.75, ...o });
    this.materials = {
      wallA: tile('wallA', { color: '#c4e6e4', envMapIntensity: 1.25 }),
      wallB: tile('wallB', { envMapIntensity: 1.05 }),
      trim: std({ color: '#0e5a66', roughness: 0.25 }),
      ceiling: std({ color: '#cfd3cc', roughness: 0.95 }),
      grid: std({ color: '#b9bfba', roughness: 0.6, metalness: 0.2 }),
      lamp: lampMaterial(),
      pipe: std({ color: '#c9b27a', roughness: 0.38, metalness: 0.85 }),
      chrome: std({ color: '#e4e9ec', roughness: 0.14, metalness: 1 }),
      steel: std({ color: '#9aa3a6', roughness: 0.32, metalness: 1 }),
      dark: std({ color: '#0b1214', roughness: 0.7 }),
      lockerBody: std({ color: '#cfc9b4', roughness: 0.5, metalness: 0.25 }),
      locker: std({ color: '#1f74ad', roughness: 0.34, metalness: 0.3, envMapIntensity: 1.2 }),
      plate: std({ color: '#f2efe0', roughness: 0.5 }),
      wood: std({ color: '#8a5a33', roughness: 0.55 }),
    };
    this.meshes = [];
    this.sets = [0, 1].map((kind) => {
      const n = Math.ceil(COUNT / 2);
      return Object.entries(segment(kind)).map(([name, geometry]) => {
        const mesh = new THREE.InstancedMesh(geometry, this.materials[name], n);
        mesh.frustumCulled = false;
        mesh.receiveShadow = !['lamp', 'ceiling'].includes(name);
        this.group.add(mesh);
        this.meshes.push(mesh);
        return mesh;
      });
    });
    this.matrix = new THREE.Matrix4();
  }

  // Posición z de cada tramo según la distancia recorrida.
  static each(distance, callback) {
    const span = SEGMENT * 2;
    const offset = ((distance % span) + span) % span;
    for (let i = 0; i < COUNT + 1; i++) callback(i, 18 + offset - i * SEGMENT);
  }

  update(distance) {
    const used = [0, 0];
    Corridor.each(distance, (i, z) => {
      const kind = i % 2;
      const slot = used[kind]++;
      this.matrix.makeTranslation(0, 0, z);
      for (const mesh of this.sets[kind]) if (slot < mesh.count) mesh.setMatrixAt(slot, this.matrix);
    });
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }
}
