// Generates build/icon.png (512) and build/icon.ico (multi-size) from public/icon.svg
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svg = fs.readFileSync(path.join(root, 'public', 'icon.svg'));
const outDir = path.join(root, 'build');
fs.mkdirSync(outDir, { recursive: true });

const render = (size) =>
  sharp(svg, { density: Math.max(72, size * 1.5) })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer();

const png512 = await render(512);
fs.writeFileSync(path.join(outDir, 'icon.png'), png512);

// Build a PNG-compressed ICO (supported on Windows Vista+)
const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = [];
for (const s of sizes) images.push({ size: s, data: await render(s) });

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(images.length, 4);

const entries = Buffer.alloc(16 * images.length);
let offset = 6 + entries.length;
images.forEach((img, i) => {
  const o = i * 16;
  entries.writeUInt8(img.size >= 256 ? 0 : img.size, o);
  entries.writeUInt8(img.size >= 256 ? 0 : img.size, o + 1);
  entries.writeUInt8(0, o + 2);
  entries.writeUInt8(0, o + 3);
  entries.writeUInt16LE(1, o + 4);
  entries.writeUInt16LE(32, o + 6);
  entries.writeUInt32LE(img.data.length, o + 8);
  entries.writeUInt32LE(offset, o + 12);
  offset += img.data.length;
});

fs.writeFileSync(path.join(outDir, 'icon.ico'), Buffer.concat([header, entries, ...images.map((i) => i.data)]));
// Also keep a 256px PNG for the web favicon fallback
fs.writeFileSync(path.join(root, 'public', 'icon.png'), await render(256));
console.log('Icons written: build/icon.png, build/icon.ico, public/icon.png');
