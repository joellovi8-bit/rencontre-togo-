// Dessine les icônes de l'application (PNG) à partir des formes de public/icon.svg.
// Usage : node scripts/make-icons.js
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, sum]);
};
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const ss = 4; // sur-échantillonnage pour des bords lisses
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const [r, g, b, a] = pixel(((x + (sx + 0.5) / ss) / size) * 32, ((y + (sy + 0.5) / ss) / size) * 32);
          acc[0] += r * a; acc[1] += g * a; acc[2] += b * a; acc[3] += a;
        }
      }
      const i = y * (size * 4 + 1) + 1 + x * 4;
      const a = acc[3] / (ss * ss);
      raw[i] = acc[3] ? Math.round(acc[0] / acc[3]) : 0;
      raw[i + 1] = acc[3] ? Math.round(acc[1] / acc[3]) : 0;
      raw[i + 2] = acc[3] ? Math.round(acc[2] / acc[3]) : 0;
      raw[i + 3] = Math.round(a * 255);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const over = (top, alpha, under) => top.map((c, i) => c * alpha + under[i] * (1 - alpha));
const GREEN = hex('#0b4f3c'), SUN = hex('#f4c430'), RED = hex('#e4573d');
// Dessin sur une grille de 32 × 32. `zoom` < 1 resserre les cercles (zone sûre des icônes « maskable »).
const draw = ({ rounded, zoom = 1 }) => (x, y) => {
  if (rounded) {
    const r = 8, cx = Math.min(Math.max(x, r), 32 - r), cy = Math.min(Math.max(y, r), 32 - r);
    if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) return [0, 0, 0, 0];
  }
  const [u, v] = [16 + (x - 16) / zoom, 16 + (y - 16) / zoom];
  let color = GREEN;
  if ((u - 12) ** 2 + (v - 16) ** 2 <= 6.5 ** 2) color = SUN;
  if ((u - 20) ** 2 + (v - 16) ** 2 <= 6.5 ** 2) color = over(RED, 0.88, color);
  return [...color, 1];
};

const out = path.join(import.meta.dirname, '..', 'public');
const icons = {
  'icon-192.png': [192, draw({ rounded: true })],
  'icon-512.png': [512, draw({ rounded: true })],
  'icon-maskable-512.png': [512, draw({ rounded: false, zoom: 0.8 })],
  'icon-180.png': [180, draw({ rounded: false, zoom: 0.9 })],
};
for (const [name, [size, fn]] of Object.entries(icons)) {
  fs.writeFileSync(path.join(out, name), png(size, fn));
  console.log(name);
}
