#!/usr/bin/env node
// The hero beams and the share image are drawn here; the mark, logo tile, banner and icons come from the owner's files.
//   node scripts/make-assets.mjs [--from "<folder with HOLLDORA.png, HOLLDORA.jpg, HOLLDORA_BANNER.jpg>"]
import sharp from "sharp";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const p = (x) => fileURLToPath(new URL(x, root));
mkdirSync(p("public/brand"), { recursive: true });
mkdirSync(p("public/art"), { recursive: true });

// With --from "<folder>", the owner's originals (never edited) are converted into public/brand first.
const fromIdx = process.argv.indexOf("--from");
if (fromIdx > 0) {
  const src = process.argv[fromIdx + 1];
  await sharp(`${src}/HOLLDORA.png`).ensureAlpha().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).resize({ height: 512 }).webp({ quality: 92, alphaQuality: 100 }).toFile(p("public/brand/holldora-mark.webp"));
  await sharp(`${src}/HOLLDORA.jpg`).resize(1024, 1024).webp({ quality: 90 }).toFile(p("public/brand/holldora-logo.webp"));
  await sharp(`${src}/HOLLDORA_BANNER.jpg`).resize(1500, 500).webp({ quality: 86 }).toFile(p("public/brand/holldora-banner.webp"));
}
// App icons and favicon from the owner's logo tile, cropped towards the mark so it still reads at 16 px.
const logoTile = readFileSync(p("public/brand/holldora-logo.webp"));
const tileSide = (await sharp(logoTile).metadata()).width;
const crop = (keep) => {
  const side = Math.round(tileSide * keep);
  const off = Math.round((tileSide - side) / 2);
  return sharp(logoTile).extract({ left: off, top: off, width: side, height: side });
};
await crop(0.8).resize(512, 512).png().toFile(p("public/icon.png"));
await crop(0.8).resize(192, 192).png().toFile(p("src/app/icon.png"));
await crop(0.8).resize(180, 180).png().toFile(p("src/app/apple-icon.png"));
const sizes = [16, 32, 48];
const icoSrc = await crop(0.72).png().toBuffer();
const pngs = await Promise.all(sizes.map((s) => sharp(icoSrc).resize(s, s, { kernel: "lanczos3" }).ensureAlpha().png().toBuffer()));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(s, o);
  head.writeUInt8(s, o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(pngs[i].length, o + 8);
  head.writeUInt32LE(offset, o + 12);
  offset += pngs[i].length;
});
writeFileSync(p("src/app/favicon.ico"), Buffer.concat([head, ...pngs]));

// Hero beams: two sheets of light fanning up from below the centre (lime and mint edges, dark core), blurred, behind the
// hero (fades in by CSS).
const W = 1920;
const H = 1080;
const sheet = (d, id) => `<path d="${d}" fill="url(#${id})"/>`;
const beams = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="l" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ccff00" stop-opacity=".0"/><stop offset=".55" stop-color="#9be000" stop-opacity=".55"/><stop offset=".85" stop-color="#ccff00" stop-opacity=".9"/><stop offset="1" stop-color="#ccff00" stop-opacity="0"/></linearGradient>
    <linearGradient id="r" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#00c2a8" stop-opacity="0"/><stop offset=".5" stop-color="#1fb57a" stop-opacity=".55"/><stop offset=".82" stop-color="#5cf2a6" stop-opacity=".85"/><stop offset="1" stop-color="#5cf2a6" stop-opacity="0"/></linearGradient>
    <linearGradient id="c" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#0b6b3a" stop-opacity=".9"/><stop offset="1" stop-color="#0b6b3a" stop-opacity="0"/></linearGradient>
    <filter id="f" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter>
    <radialGradient id="v" cx="50%" cy="40%" r="70%"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="#040904"/>
  <g filter="url(#f)">
    ${sheet(`M 980 1180 C 760 760 420 380 -120 -80 L 420 -80 C 700 300 900 700 1000 1180 Z`, "l")}
    ${sheet(`M 960 1180 C 1180 760 1520 380 2060 -80 L 1500 -80 C 1240 300 1040 700 940 1180 Z`, "r")}
    ${sheet(`M 900 1180 C 860 800 820 400 760 -80 L 1160 -80 C 1100 400 1060 800 1020 1180 Z`, "c")}
    ${sheet(`M 1000 1180 C 1300 900 1700 700 2060 560 L 2060 860 C 1700 960 1300 1080 1040 1180 Z`, "l")}
    ${sheet(`M 920 1180 C 620 900 220 700 -140 560 L -140 860 C 220 960 620 1080 880 1180 Z`, "r")}
  </g>
  <rect width="${W}" height="${H}" fill="url(#v)"/>
</svg>`;
await sharp(Buffer.from(beams)).webp({ quality: 80 }).toFile(p("public/art/beams.webp"));

// Share image 1200x630: wordmark, the question, a cluster of bubbles. No address, no number.
let cluster = "";
const rnd = (() => {
  let s = 7;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
})();
const cols = ["#ccff00", "#5cf2a6", "#1fb5a0", "#93a64a"];
const placed = [];
for (let i = 0; i < 70; i++) {
  const r = Math.max(5, 72 * Math.pow(0.93, i));
  for (let k = 0; k < 400; k++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * 230;
    const x = 990 + Math.cos(a) * d;
    const y = 315 + Math.sin(a) * d * 0.95;
    if (placed.every((q) => Math.hypot(q.x - x, q.y - y) > q.r + r + 3) && x - r > 790 && x + r < 1190 && y - r > 20 && y + r < 610) {
      placed.push({ x, y, r });
      cluster += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${cols[i % 4]}" fill-opacity="${i < 3 ? 0.95 : 0.6}"/>`;
      break;
    }
  }
}
const sans = "Montserrat, Helvetica, Arial, sans-serif";
const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <rect width="1200" height="630" fill="#030603"/>
  <rect width="1200" height="630" fill="url(#g)"/>
  <defs><radialGradient id="g" cx="78%" cy="40%" r="60%"><stop offset="0" stop-color="#0b6b3a" stop-opacity=".55"/><stop offset="1" stop-color="#030603" stop-opacity="0"/></radialGradient></defs>
  ${cluster}
  <text x="175" y="132" font-family="${sans}" font-size="44" font-weight="700" fill="#ffffff">holldora</text>
  <text x="80" y="290" font-family="${sans}" font-size="48" font-weight="700" fill="#ffffff">Who holds the stock</text>
  <text x="80" y="352" font-family="${sans}" font-size="48" font-weight="700" fill="#ffffff">tokens on Robinhood Chain?</text>
  <text x="80" y="430" font-family="${sans}" font-size="25" fill="#d6dccf">Every holder, every day, from transfer events.</text>
  <text x="80" y="548" font-family="Menlo, monospace" font-size="21" fill="#ccff00">holders · top 10 · pools · lending · one root per day</text>
</svg>`;
const ogMark = await sharp(p("public/brand/holldora-mark.webp")).resize(76, 76, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
await sharp(Buffer.from(og)).composite([{ input: ogMark, left: 80, top: 79 }]).jpeg({ quality: 88 }).toFile(p("src/app/opengraph-image.jpg"));
const sha8 = createHash("sha256").update(readFileSync(p("src/app/opengraph-image.jpg"))).digest("hex").slice(0, 8);
const seo = p("src/lib/seo.ts");
writeFileSync(seo, readFileSync(seo, "utf8").replace(/OG_V = "[0-9a-f]{8}"/, `OG_V = "${sha8}"`));
console.log(`assets written, share image ?v=${sha8}`);
