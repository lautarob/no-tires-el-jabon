// Piso mojado: baldosas PBR con charcos, espuma y reflejo real de la escena.
import * as THREE from 'three';

function noiseTexture(size = 256) {
  // Ruido suave que se repite sin costuras.
  const data = new Uint8Array(size * size * 4);
  const layers = [4, 8, 16, 32].map((n) => ({ n, v: Float32Array.from({ length: n * n }, Math.random) }));
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const out = [0, 0];
      layers.forEach(({ n, v }, k) => {
        for (const c of [0, 1]) {
          const u = ((x / size + c * 0.37) % 1) * n;
          const w = ((y / size + c * 0.71) % 1) * n;
          const [i, j] = [Math.floor(u), Math.floor(w)];
          const [f, g] = [smooth(u - i), smooth(w - j)];
          const at = (a, b) => v[((b + n) % n) * n + ((a + n) % n)];
          out[c] += ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g) / 2 ** (k + 1);
        }
      });
      const p = (y * size + x) * 4;
      data[p] = out[0] * 255;
      data[p + 1] = out[1] * 255;
      data[p + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export class Floor {
  constructor(tex) {
    this.uniforms = {
      tReflect: { value: null },
      reflectMatrix: { value: new THREE.Matrix4() },
      reflectOn: { value: 0 },
      travel: { value: 0 },
      clock: { value: 0 },
      tNoise: { value: noiseTexture() },
      tFoam: { value: tex.foam },
    };
    const material = new THREE.MeshStandardMaterial({ map: tex.floor, normalMap: tex.floor_n, roughnessMap: tex.floor_r, roughness: 0.8, color: '#b9c8c6' });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec4 vR; uniform mat4 reflectMatrix;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vR = reflectMatrix * wp;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vW; varying vec4 vR;
          uniform sampler2D tReflect, tNoise, tFoam; uniform float reflectOn, travel, clock;
          float puddle, suds; vec2 ripple;`)
        .replace('#include <map_fragment>', `
          vec2 fp = vec2(vW.x, vW.z - travel);
          vec4 texelColor = texture2D(map, fp * 0.55);
          vec2 n1 = texture2D(tNoise, fp * vec2(0.21, 0.13)).rg;
          puddle = smoothstep(0.47, 0.53, n1.r + abs(vW.x) * 0.012);
          ripple = (texture2D(tNoise, fp * 1.7 + vec2(clock * 0.05, clock * 0.031)).rg - 0.47);
          float edge = smoothstep(0.9, 2.2, abs(vW.x));
          vec4 foam = texture2D(tFoam, fp * 0.62 + ripple * 0.03);
          vec4 foam2 = texture2D(tFoam, fp * 1.37 + 0.37);
          float patches = smoothstep(0.55 - edge * 0.16, 0.72 - edge * 0.12, n1.g);
          suds = clamp((foam.a * 1.5 + foam2.a * 0.9) * patches, 0.0, 1.0);
          texelColor.rgb *= mix(0.86, 0.5, puddle);
          diffuseColor *= texelColor;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.96, 0.97), suds * 0.92);`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = roughness * texture2D(roughnessMap, fp * 0.55).g;
          roughnessFactor = mix(mix(roughnessFactor * 0.62, 0.05, puddle), 0.8, suds);`)
        .replace('#include <normal_fragment_maps>', `
          vec3 tn = texture2D(normalMap, fp * 0.55).xyz * 2.0 - 1.0;
          tn.xy = mix(tn.xy, ripple * 0.12, puddle * 0.92);
          normal = normalize((viewMatrix * vec4(normalize(vec3(tn.x, tn.z, -tn.y)), 0.0)).xyz);`)
        .replace('#include <opaque_fragment>', `
          if (reflectOn > 0.5) {
            vec2 ruv = vR.xy / vR.w;
            vec2 wob = ripple * mix(0.05, 0.022, puddle) + tn.xy * 0.05 * (1.0 - puddle);
            vec3 mirror = texture2D(tReflect, ruv + wob).rgb;
            if (puddle < 0.9) mirror = mirror * 0.4 + 0.3 * (texture2D(tReflect, ruv + wob + vec2(0.006, 0.012)).rgb + texture2D(tReflect, ruv + wob - vec2(0.006, -0.018)).rgb);
            mirror = min(mirror, vec3(0.95)); // el reflejo de las lámparas no quema el piso
            float fres = 0.05 + 0.95 * pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 4.0);
            float amount = clamp(mix(0.16 + fres * 0.6, 0.3 + fres * 0.85, puddle), 0.0, 0.92) * (1.0 - suds);
            outgoingLight = mix(outgoingLight, mirror, amount);
          }
          #include <opaque_fragment>`);
    };
    const geometry = new THREE.PlaneGeometry(4.7, 60);
    geometry.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.position.z = -10;
    this.mesh.receiveShadow = true;
    this.camera = new THREE.PerspectiveCamera();
    this.target = null;
  }

  setReflection(scale) {
    this.scale = scale;
    this.uniforms.reflectOn.value = scale ? 1 : 0;
    this.target?.dispose();
    this.target = null;
  }

  // Dibuja la escena vista desde abajo del piso, como un espejo.
  renderReflection(renderer, scene, camera, width, height) {
    if (!this.scale) return;
    const w = Math.max(64, Math.round(width * this.scale));
    const h = Math.max(64, Math.round(height * this.scale));
    if (!this.target || this.target.width !== w || this.target.height !== h) {
      this.target?.dispose();
      this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
      this.uniforms.tReflect.value = this.target.texture;
    }
    const v = this.camera;
    camera.updateMatrixWorld();
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    const look = new THREE.Vector3(0, 0, -1).applyMatrix4(new THREE.Matrix4().extractRotation(camera.matrixWorld)).add(eye);
    const up = new THREE.Vector3(0, 1, 0).applyMatrix4(new THREE.Matrix4().extractRotation(camera.matrixWorld));
    v.position.set(eye.x, -eye.y, eye.z);
    v.up.set(up.x, -up.y, up.z).multiplyScalar(-1);
    v.lookAt(look.x, -look.y, look.z);
    v.updateMatrixWorld();
    v.projectionMatrix.copy(camera.projectionMatrix);
    this.uniforms.reflectMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    // Recorte: el plano cercano coincide con el piso.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.003).applyMatrix4(v.matrixWorldInverse);
    const c = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = v.projectionMatrix;
    const q = new THREE.Vector4((Math.sign(c.x) + p.elements[8]) / p.elements[0], (Math.sign(c.y) + p.elements[9]) / p.elements[5], -1, (1 + p.elements[10]) / p.elements[14]);
    c.multiplyScalar(2 / c.dot(q));
    p.elements[2] = c.x;
    p.elements[6] = c.y;
    p.elements[10] = c.z + 1;
    p.elements[14] = c.w;
    v.projectionMatrixInverse.copy(p).invert();
    this.mesh.visible = false;
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, v);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = shadows;
    this.mesh.visible = true;
  }

  update(travel, clock) {
    this.uniforms.travel.value = travel;
    this.uniforms.clock.value = clock;
  }
}
