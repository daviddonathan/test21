// Regenerates the desktop icon set from assets/icon.png (1024x1024 master).
// Usage: npm run icons
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const assets = path.resolve(fileURLToPath(new URL("../assets", import.meta.url)));
const master = path.join(assets, "icon.png");

const PNG_SIZES = [16, 32, 48, 64, 128, 256, 512];

function toIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  const entries = [];
  let offset = 6 + images.length * 16;

  for (const { size, buffer } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buffer.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += buffer.length;
  }

  return Buffer.concat([header, ...entries, ...images.map((image) => image.buffer)]);
}

const source = sharp(master);
const metadata = await source.metadata();
if (!metadata.width || metadata.width < 512) {
  throw new Error(`assets/icon.png must be at least 512px (got ${metadata.width ?? 0}).`);
}

for (const size of PNG_SIZES) {
  const out = path.join(assets, `icon-${size}.png`);
  await sharp(master)
    .resize(size, size, { fit: "cover" })
    .png()
    .toFile(out);
  console.log(`wrote ${path.relative(process.cwd(), out)}`);
}

const icoSizes = [16, 32, 48, 64, 128, 256];
const icoImages = await Promise.all(
  icoSizes.map(async (size) => ({
    size,
    buffer: await sharp(master).resize(size, size, { fit: "cover" }).png().toBuffer(),
  })),
);
await fs.writeFile(path.join(assets, "icon.ico"), toIco(icoImages));
console.log("wrote assets/icon.ico");

// electron-builder converts assets/icon.png to .icns on macOS builds.
