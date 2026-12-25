/*
 * App icons (192x192, 512x512) banata hai — bina kisi image library ke.
 * Chalao: node scripts/gen-icons.js
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT_DIR = path.join(__dirname, '..', 'public', 'icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------- Minimal PNG encoder ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- Icon artwork ----------

// 7x7 QR-jaisa pattern (1 = dark module)
const QR7 = [
  '1110111',
  '1010101',
  '1110111',
  '0001000',
  '1110101',
  '1010011',
  '1110110',
];

function inRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function colorAt(nx, ny) {
  // Indigo → violet gradient background
  const t = ny;
  const bg = [
    Math.round(49 + (109 - 49) * t),
    Math.round(46 + (40 - 46) * t),
    Math.round(129 + (217 - 129) * t),
  ];

  // Ticket ke side ke notches (background color se cut)
  const notchL = (nx - 0.14) * (nx - 0.14) + (ny - 0.5) * (ny - 0.5) < 0.05 * 0.05;
  const notchR = (nx - 0.86) * (nx - 0.86) + (ny - 0.5) * (ny - 0.5) < 0.05 * 0.05;
  if (notchL || notchR) return bg;

  // White ticket
  if (!inRoundRect(nx, ny, 0.14, 0.29, 0.86, 0.71, 0.055)) return bg;

  // QR pattern on ticket
  const qx0 = 0.33;
  const qx1 = 0.67;
  const qy0 = 0.33;
  const qy1 = 0.67;
  if (nx >= qx0 && nx < qx1 && ny >= qy0 && ny < qy1) {
    const cell = (qx1 - qx0) / 7;
    const col = Math.floor((nx - qx0) / cell);
    const row = Math.floor((ny - qy0) / cell);
    if (QR7[row] && QR7[row][col] === '1') return [49, 46, 129];
  }
  return [255, 255, 255];
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const SS = 2; // 2x2 supersampling
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const nx = (x + (sx + 0.5) / SS) / size;
          const ny = (y + (sy + 0.5) / SS) / size;
          const c = colorAt(nx, ny);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const n = SS * SS;
      const i = (y * size + x) * 4;
      rgba[i] = Math.round(r / n);
      rgba[i + 1] = Math.round(g / n);
      rgba[i + 2] = Math.round(b / n);
      rgba[i + 3] = 255;
    }
  }
  return encodePng(size, size, rgba);
}

for (const size of [192, 512]) {
  const file = path.join(OUT_DIR, `icon-${size}.png`);
  fs.writeFileSync(file, renderIcon(size));
  console.log('Banaya:', file);
}
