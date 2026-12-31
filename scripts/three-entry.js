// Lo único que usa el juego de Three.js. Se empaqueta en vendor/three.bundle.min.js:
// npx esbuild scripts/three-entry.js --bundle --minify --format=esm --outfile=vendor/three.bundle.min.js
export * from 'three';
export { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
export { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
export { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
export { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
export { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
export { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
export { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
export { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
