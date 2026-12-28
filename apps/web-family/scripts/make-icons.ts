import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { colors } from '@fc/app/src/theme';

type Rgb = readonly [number, number, number];
type Shape = { kind: 'circle'; x: number; y: number; r: number } | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; r: number };

// Original jumping-figure mark in unit coordinates; everything stays inside the maskable safe zone (radius 0.4).
const FIGURE: readonly Shape[] = [
  { kind: 'circle', x: 0.5, y: 0.255, r: 0.072 },
  { kind: 'line', x1: 0.5, y1: 0.36, x2: 0.5, y2: 0.58, r: 0.045 },
  { kind: 'line', x1: 0.5, y1: 0.4, x2: 0.33, y2: 0.25, r: 0.036 },
  { kind: 'line', x1: 0.5, y1: 0.4, x2: 0.67, y2: 0.25, r: 0.036 },
  { kind: 'line', x1: 0.5, y1: 0.58, x2: 0.37, y2: 0.8, r: 0.04 },
  { kind: 'line', x1: 0.5, y1: 0.58, x2: 0.63, y2: 0.8, r: 0.04 },
];

const OUTPUTS = [
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'apple-touch-icon.png', size: 180 },
] as const;

function hex(color: string): Rgb {
  const n = Number.parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function distance(s: Shape, x: number, y: number): number {
  if (s.kind === 'circle') return Math.hypot(x - s.x, y - s.y) - s.r;
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (s.x1 + t * dx), y - (s.y1 + t * dy)) - s.r;
}

function render(size: number, background: Rgb, foreground: Rgb): Buffer {
  const rowBytes = size * 3 + 1;
  const raw = Buffer.alloc(rowBytes * size);
  for (let py = 0; py < size; py++) {
    raw[py * rowBytes] = 0;
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) / size;
      const y = (py + 0.5) / size;
      const d = Math.min(...FIGURE.map((s) => distance(s, x, y))) * size;
      const cover = Math.max(0, Math.min(1, 0.5 - d));
      for (let c = 0; c < 3; c++) {
        raw[py * rowBytes + 1 + px * 3 + c] = Math.round((background[c] as number) * (1 - cover) + (foreground[c] as number) * cover);
      }
    }
  }
  return raw;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const byte of data) c = (CRC_TABLE[(c ^ byte) & 255] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function png(size: number, raw: Buffer): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(2, 9);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const outDir = new URL('../public/icons/', import.meta.url);
mkdirSync(outDir, { recursive: true });
for (const { file, size } of OUTPUTS) {
  writeFileSync(new URL(file, outDir), png(size, render(size, hex(colors.primary), hex(colors.onPrimary))));
}
