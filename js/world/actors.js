// Personajes: materiales de piel y toalla, animación de carrera y brazos por cinemática inversa.
import * as THREE from 'three';

const V = () => new THREE.Vector3();
const A = V(), B = V(), C = V(), D = V(), E = V();
const Q = new THREE.Quaternion(), R = new THREE.Quaternion(), S = new THREE.Quaternion();
const M = new THREE.Matrix4();

// Color medio de la textura de piel del jugador: el tono elegido se logra dividiendo por él.
const SKIN_AVERAGE = new THREE.Color().setRGB(0.915, 0.731, 0.611, THREE.SRGBColorSpace);

export function skinTint(hex) {
  const c = new THREE.Color(hex);
  const lift = 1 + 0.5 * (1 - c.r); // los tonos oscuros pierden detalle con la luz del vestuario
  return new THREE.Color((lift * c.r) / SKIN_AVERAGE.r, (lift * c.g) / SKIN_AVERAGE.g, (lift * c.b) / SKIN_AVERAGE.b);
}

// Piel húmeda: brillo en el borde y luz cálida que se cuela en las sombras.
export function skinMaterial(options) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5, envMapIntensity: 1, ...options });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
      outgoingLight += diffuseColor.rgb * vec3(0.55, 0.16, 0.08) * (0.10 + rim * 0.5);
      #include <opaque_fragment>`);
  };
  return m;
}

export class Actor {
  constructor(root, animations, tex, { skin, tint = '#ffffff', towel, sole = '#1d3f7a', strap = '#f2c230', shadow = true }) {
    this.root = root;
    this.materials = {};
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const make = {
      body: () => skinMaterial({ map: tex[skin], normalMap: tex[`${skin}_n`], normalScale: new THREE.Vector2(0.9, 0.9), color: tint, roughness: skin === 'cacho' ? 0.4 : 0.48 }),
      towel: () => std({ color: towel, map: tex.terry, normalMap: tex.terry_n, normalScale: new THREE.Vector2(1.6, 1.6), roughness: 0.97, side: THREE.DoubleSide }),
      band: () => std({ color: '#f7f4ea', normalMap: tex.terry_n, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.97 }),
      sole: () => std({ color: sole, roughness: 0.7 }),
      strap: () => std({ color: strap, roughness: 0.4 }),
      hair: () => std({ color: '#1d110a', roughness: 0.42, side: THREE.DoubleSide, map: tex.strands }),
      hairmesh: () => std({ map: tex.hair, alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.55 }),
      brow: () => std({ map: skin === 'cacho' ? tex.browA : tex.browB, transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
      eye: () => std({ map: tex.eye, roughness: 0.06, envMapIntensity: 1.3 }),
      teeth: () => std({ map: tex.teeth, roughness: 0.25 }),
    };
    this.bones = {};
    root.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (!o.isMesh) return;
      const name = o.name.replace(/_\d+$/, '');
      o.material = this.materials[name] ??= (make[name] ?? make.sole)();
      o.frustumCulled = false;
      o.castShadow = shadow && !['brow', 'eye', 'teeth'].includes(name);
      o.receiveShadow = !['eye', 'teeth', 'brow'].includes(name);
      if (name === 'body') this.body = o;
    });
    this.rest = Object.fromEntries(Object.entries(this.bones).map(([k, b]) => [k, b.quaternion.clone()]));
    this.hipRest = this.bones.Hips.position.clone();
    root.updateMatrixWorld(true);
    // Ejes de cada mano en reposo: hacia los dedos y normal de la palma.
    this.hands = {};
    for (const [side, prefix, thumb] of [[-1, 'Right', 'RThumb'], [1, 'Left', 'LThumb']]) {
      const hand = this.bones[`${prefix}Hand`];
      const local = (bone) => hand.worldToLocal(bone.getWorldPosition(V()));
      const fingers = local(this.bones[`${prefix}FingerBase`]).normalize();
      const across = local(this.bones[thumb]).normalize();
      const palm = V().crossVectors(fingers, across).multiplyScalar(side === 1 ? -1 : 1).normalize();
      this.hands[prefix] = { basis: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(palm, fingers).normalize(), palm, fingers)).invert() };
    }
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const clip of animations) {
      const action = this.mixer.clipAction(clip);
      action.play();
      action.weight = 0;
      this.actions[clip.name] = action;
    }
    this.gait = { run: 0, walk: 0 };
    this.arm = { Left: 0, Right: 0 };
  }

  setTint(color) {
    this.materials.body.color.copy(color);
  }

  morph(name, value, dt = 1) {
    const i = this.body?.morphTargetDictionary?.[name];
    if (i === undefined) return;
    const list = this.body.morphTargetInfluences;
    list[i] += (value - list[i]) * Math.min(1, dt * 14);
  }

  // Mezcla de pasos: run y walk entre 0 y 1; lo que falta queda parado.
  animate(dt, { run = 0, walk = 0, rate = 1 }) {
    for (const [k, target] of [['run', run], ['walk', walk]]) {
      if (!this.actions[k]) continue;
      this.gait[k] += (target - this.gait[k]) * Math.min(1, dt * 7);
      this.actions[k].setEffectiveWeight(this.gait[k]);
    }
    const total = this.gait.run + this.gait.walk;
    this.mixer.update(dt * rate);
    if (total < 0.98) {
      const k = 1 - Math.min(1, total);
      for (const [name, bone] of Object.entries(this.bones)) if (this.rest[name]) bone.quaternion.slerp(this.rest[name], k);
      this.bones.Hips.position.lerp(this.hipRest, k);
    }
  }

  // Gira un hueso en ejes del mundo.
  turn(name, axis, angle) {
    const bone = this.bones[name];
    bone.parent.getWorldQuaternion(Q);
    R.setFromAxisAngle(axis, angle);
    bone.quaternion.premultiply(S.copy(Q).invert().multiply(R).multiply(Q));
    bone.updateMatrixWorld(true);
  }

  #aim(bone, child, target) {
    bone.getWorldPosition(A);
    child.getWorldPosition(B).sub(A).normalize();
    C.copy(target).sub(A).normalize();
    R.setFromUnitVectors(B, C);
    bone.parent.getWorldQuaternion(Q);
    bone.quaternion.premultiply(S.copy(Q).invert().multiply(R).multiply(Q));
    bone.updateMatrixWorld(true);
  }

  // Lleva la mano a un punto del mundo. palm y fingers orientan la mano.
  reach(prefix, target, pole, { palm, fingers, amount = 1 }) {
    const [upper, fore, hand] = ['Arm', 'ForeArm', 'Hand'].map((k) => this.bones[prefix + k]);
    const before = [upper, fore, hand].map((b) => b.quaternion.clone());
    const shoulder = upper.getWorldPosition(V());
    const elbow = fore.getWorldPosition(V());
    const wrist = hand.getWorldPosition(V());
    const a = shoulder.distanceTo(elbow);
    const b = elbow.distanceTo(wrist);
    const dir = V().copy(target).sub(shoulder);
    const d = Math.min(dir.length(), (a + b) * 0.985);
    dir.normalize();
    const along = (a * a - b * b + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, a * a - along * along));
    const side = D.copy(pole).sub(E.copy(dir).multiplyScalar(pole.dot(dir))).normalize();
    const joint = V().copy(shoulder).addScaledVector(dir, along).addScaledVector(side, h);
    this.#aim(upper, fore, joint);
    this.#aim(fore, hand, V().copy(shoulder).addScaledVector(dir, d));
    if (palm) {
      const f = fingers.clone().normalize();
      const p = palm.clone().sub(f.clone().multiplyScalar(palm.dot(f))).normalize();
      M.makeBasis(V().crossVectors(p, f).normalize(), p, f);
      R.setFromRotationMatrix(M).multiply(this.hands[prefix].basis);
      hand.parent.getWorldQuaternion(Q);
      hand.quaternion.copy(Q.invert().multiply(R));
    }
    if (amount < 1) [upper, fore, hand].forEach((bone, i) => bone.quaternion.slerpQuaternions(before[i], bone.quaternion.clone(), amount));
    upper.updateMatrixWorld(true);
  }

  // Punto apenas por encima de la palma.
  palmPoint(prefix, out) {
    this.bones[`${prefix}Hand`].getWorldPosition(out);
    return out.lerp(this.bones[`${prefix}FingerBase`].getWorldPosition(E), 0.85);
  }
}
