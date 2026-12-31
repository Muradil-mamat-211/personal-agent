'use strict';
const fs = require('node:fs');
const path = require('node:path');

const extRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extRoot, '..');
const dst = path.join(extRoot, 'media', 'studio');

const pairs = [
  ['web/studio.css', 'studio.css'],
  ['web/studio.js', 'studio.js'],
  ['web/mark.svg', 'mark.svg'],
  ['web/fonts/geist-variable.woff2', 'geist-variable.woff2'],
  ['web/vendor/agent-mascot.js', 'vendor/agent-mascot.js'],
  ['web/vendor/three.module.min.js', 'vendor/three.module.min.js'],
  ['web/vendor/BLOB-ATELIER-MIT-LICENSE.txt', 'vendor/BLOB-ATELIER-MIT-LICENSE.txt'],
  ['web/vendor/THREE-MIT-LICENSE.txt', 'vendor/THREE-MIT-LICENSE.txt'],
];

fs.mkdirSync(path.join(dst, 'vendor'), { recursive: true });
for (const [srcRel, dstName] of pairs) {
  const srcPath = path.join(repoRoot, srcRel);
  const dstPath = path.join(dst, dstName);
  fs.copyFileSync(srcPath, dstPath);
  const size = fs.statSync(dstPath).size;
  console.log(`Synced ${srcRel} -> media/studio/${dstName} (${size} bytes)`);
}
