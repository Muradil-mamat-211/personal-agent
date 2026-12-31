'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

// Pure Node.js 4x supersampled renderer for the user's exact M monogram -> 128x128 RGBA PNG.
const SIZE = 128;
const SS = 4;

function clamp(v, min = 0, max = 1) {
  return v < min ? min : v > max ? max : v;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const hit = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function distToPolyline(px, py, pts, closed = false) {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSegment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < best) best = d;
  }
  if (closed && pts.length > 2) {
    const d = distToSegment(px, py, pts.at(-1)[0], pts.at(-1)[1], pts[0][0], pts[0][1]);
    if (d < best) best = d;
  }
  return best;
}

function roundedRectSDF(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - hw + r;
  const dy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

const M_POLY = [
  [20, 136],
  [20, 32],
  [48, 32],
  [90, 83],
  [132, 32],
  [160, 32],
  [160, 136],
  [132, 136],
  [132, 76],
  [90, 127],
  [48, 76],
  [48, 136],
];

const M_INNER = [
  [37, 119],
  [37, 51],
  [43, 51],
  [90, 108],
  [137, 51],
  [143, 51],
  [143, 119],
];

const SPARK1 = [
  [145, 8],
  [149, 18],
  [159, 22],
  [149, 26],
  [145, 36],
  [141, 26],
  [131, 22],
  [141, 18],
];

const SPARK2 = [
  [165, 39],
  [167.5, 45.5],
  [174, 48],
  [167.5, 50.5],
  [165, 57],
  [162.5, 50.5],
  [156, 48],
  [162.5, 45.5],
];

function blend(dst, sr, sg, sb, sa) {
  const a = clamp(sa);
  const inv = 1 - a;
  const outA = a + dst[3] * inv;
  if (outA <= 1e-6) return [0, 0, 0, 0];
  return [
    (sr * a + dst[0] * dst[3] * inv) / outA,
    (sg * a + dst[1] * dst[3] * inv) / outA,
    (sb * a + dst[2] * dst[3] * inv) / outA,
    outA,
  ];
}

function sample(px, py) {
  let col = [0, 0, 0, 0];
  // Subtle dark rounded square backdrop (#0F172A) matching the M monogram stroke
  const bx = (px / SIZE) * 128;
  const by = (py / SIZE) * 128;
  if (roundedRectSDF(bx, by, 64, 64, 60, 60, 26) <= 0) {
    col = [0x0f, 0x17, 0x2a, 1];
  }
  // Map 128x128 square into 180x160 viewBox with comfortable padding
  const scale = 104 / 180;
  const x = (px - (SIZE - 180 * scale) / 2) / scale;
  const y = (py - (SIZE - 160 * scale) / 2) / scale;

  if (pointInPolygon(x, y, M_POLY)) {
    col = blend(col, 0x2d, 0xd4, 0xbf, 1);
  }
  if (distToPolyline(x, y, M_INNER, false) <= 2.2) {
    col = blend(col, 0xf8, 0xfa, 0xfc, 1);
  }
  if (pointInPolygon(x, y, SPARK1)) {
    col = blend(col, 0xf5, 0x9e, 0x0b, 1);
  }
  if (pointInPolygon(x, y, SPARK2)) {
    col = blend(col, 0xf8, 0xfa, 0xfc, 1);
  }
  return col;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function buildPng() {
  const stride = 1 + SIZE * 4;
  const raw = Buffer.alloc(stride * SIZE);
  for (let y = 0; y < SIZE; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < SIZE; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const [sr, sg, sb, sa] = sample(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS);
          r += sr * sa;
          g += sg * sa;
          b += sb * sa;
          a += sa;
        }
      }
      const off = y * stride + 1 + x * 4;
      const n = SS * SS;
      if (a > 0) {
        raw[off] = Math.round(clamp(r / a, 0, 255));
        raw[off + 1] = Math.round(clamp(g / a, 0, 255));
        raw[off + 2] = Math.round(clamp(b / a, 0, 255));
        raw[off + 3] = Math.round(clamp((a / n) * 255, 0, 255));
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outPath = path.join(__dirname, '..', 'media', 'icon.png');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, buildPng());
console.log('Generated M monogram', outPath, fs.statSync(outPath).size, 'bytes');
