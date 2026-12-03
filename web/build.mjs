import fs from 'node:fs';

const files = [
  ['/', 'index.html', 'text/html'],
  ['/history', 'history.html', 'text/html'],
  ['/login', 'login.html', 'text/html'],
  ['/access', 'access.html', 'text/html'],
  ['/sync', 'sync.html', 'text/html'],
  ['/sync.js', 'sync.js', 'text/javascript'],
  ['/rift-sync.mjs', 'rift-sync.mjs', 'application/octet-stream'],
  ['/login.js', 'login.js', 'text/javascript'],
  ['/access.js', 'access.js', 'text/javascript'],
  ['/match', 'records.html', 'text/html'],
  ['/party', 'records.html', 'text/html'],
  ['/app.js', 'app.js', 'text/javascript'],
  ['/home.js', 'home.js', 'text/javascript'],
  ['/records.js', 'records.js', 'text/javascript'],
  ['/match-format.js', 'match-format.js', 'text/javascript'],
  ['/replay.js', 'replay.js', 'text/javascript'],
  ['/replay-map.js', 'replay-map.js', 'text/javascript'],
  ['/replay-scene.js', 'replay-scene.js', 'text/javascript'],
  ['/replay-terrain.js', 'replay-terrain.js', 'text/javascript'],
  ['/replay-portraits.js', 'replay-portraits.js', 'text/javascript'],
  ['/replay.css', 'replay.css', 'text/css'],
  ['/champions.json', 'champions.json', 'application/json'],
  ['/style.css', 'style.css', 'text/css'],
  ['/home.css', 'home.css', 'text/css'],
];
for (const file of fs.readdirSync('public/media')) {
  if (file.endsWith('.webp')) files.push(['/media/' + file, 'media/' + file, 'image/webp']);
}
const assets = Object.fromEntries(files.map(([url, file, mime]) => {
  const encoding = mime === 'image/webp' ? 'base64' : 'utf8';
  return [url, [fs.readFileSync('public/' + file, encoding), mime]];
}));
for (const file of ['three.module.min.js', 'three.core.min.js']) {
  const source = fs.readFileSync('node_modules/three/build/' + file, 'utf8');
  assets['/vendor/' + file] = [source, 'text/javascript'];
}
assets['/vendor/three-license.txt'] = [fs.readFileSync('node_modules/three/LICENSE', 'utf8'), 'text/plain'];
const demoFixtureSource = fs.readFileSync('demo/match.json', 'utf8');
const worker = ['validate.js', 'matches.js', 'replay.js', 'access.js', 'index.js', 'demo.js']
  .map(file => fs.readFileSync('worker/' + file, 'utf8')).join('\n');

fs.mkdirSync('dist/server', { recursive: true });
fs.writeFileSync('dist/server/index.js', 'const assets = ' + JSON.stringify(assets) + ';\n' +
  'const demoFixture = ' + JSON.stringify(JSON.parse(demoFixtureSource)) + ';\n' + worker);
