// Cambia la versión de nuestro JS y CSS en index.html para que nadie juegue con
// archivos viejos de la caché. Correr antes de publicar: npm run bump
// Three.js (vendor/) queda fuera: cambia solo cuando se actualiza la librería.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const modules = readdirSync('js', { recursive: true })
  .map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.js'))
  .sort();
const hash = createHash('sha256');
for (const file of ['style.css', ...modules.map((m) => `js/${m}`)]) hash.update(readFileSync(file));
const version = hash.digest('hex').slice(0, 8);

const imports = {
  three: './vendor/three.bundle.min.js',
  ...Object.fromEntries(modules.map((m) => [`./js/${m}`, `./js/${m}?v=${version}`])),
};
const html = readFileSync('index.html', 'utf8')
  .replace(/<script type="importmap">.*?<\/script>/s, `<script type="importmap">${JSON.stringify({ imports })}</script>`)
  .replace(/style\.css(\?v=\w+)?"/, `style.css?v=${version}"`)
  .replace(/js\/main\.js(\?v=\w+)?"><\/script>/, `js/main.js?v=${version}"></script>`);
if (process.argv.includes('--check')) {
  if (html !== readFileSync('index.html', 'utf8')) {
    console.error('index.html apunta a una versión vieja: corré npm run bump');
    process.exit(1);
  }
} else writeFileSync('index.html', html);
