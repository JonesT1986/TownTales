// Share picture for Facebook and texts (Dec 8 2026): /og/<town>.png, 1200x630.
// A town with a Main Street photo uses that photo; every other town gets a card with its name.
const zlib = require('zlib');
const font = require('./_ogfont');
const { progressFor } = require('./_goals');
const { getTowns } = require('./_towns');

const W = 1200, H = 630;
const PAPER = [247, 241, 229], INK = [43, 38, 32], BAR = [122, 62, 38], SOFT = [150, 130, 105];
let glyphs = null;

const measure = (s, px) => [...s].reduce((n, c) => n + (font.sizes[px].g[c] || font.sizes[px].g['?'])[0], 0);

function rect(buf, x, y, w, h, c) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const o = j * (W * 3 + 1) + 1 + i * 3; buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; }
}
function text(buf, s, px, top, c) {
  if (!glyphs) glyphs = zlib.inflateSync(Buffer.from(font.data, 'base64'));
  let x = Math.round((W - measure(s, px)) / 2);
  for (const ch of s) {
    const [adv, dx, dy, w, h, at] = font.sizes[px].g[ch] || font.sizes[px].g['?'];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = glyphs[at + j * w + i] / 255, X = x + dx + i, Y = top + dy + j;
      if (!a || X < 0 || X >= W || Y < 0 || Y >= H) continue;
      const o = Y * (W * 3 + 1) + 1 + X * 3;
      for (let k = 0; k < 3; k++) buf[o + k] = Math.round(buf[o + k] * (1 - a) + c[k] * a);
    }
    x += adv;
  }
}

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]);
  let c = 0xffffffff; for (const b of body) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE((c ^ 0xffffffff) >>> 0, body.length + 4);
  return out;
}

function card(name) {
  const buf = Buffer.alloc((W * 3 + 1) * H);
  rect(buf, 0, 0, W, H, PAPER);
  rect(buf, 0, 0, W, 22, BAR); rect(buf, 0, H - 22, W, 22, BAR);
  text(buf, 'Did you grow up in', 56, 118, INK);
  // Long names drop to a smaller size, then wrap to two lines.
  const q = (name || 'a small town') + '?';
  let px = measure(q, 104) <= W - 120 ? 104 : 56, lines = [q];
  if (measure(q, px) > W - 120) {
    const words = q.split(' '); let a = '';
    while (words.length > 1 && measure((a + ' ' + words[0]).trim(), px) <= W - 120) a = (a + ' ' + words.shift()).trim();
    lines = [a, words.join(' ')].filter(Boolean);
  }
  lines.forEach((l, i) => text(buf, l, px, (px === 104 ? 218 : 230) + i * 70, BAR));
  rect(buf, 450, 388, 300, 3, SOFT);
  text(buf, 'Share an old photo', 56, 420, INK);
  text(buf, 'TownTales.ca', 40, 528, SOFT);
  const head = Buffer.alloc(13); head.writeUInt32BE(W, 0); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(buf)), chunk('IEND', Buffer.alloc(0))]);
}

async function mainStreet(slug) {
  const p = await progressFor(slug);
  const u = String((p && p.mainStreet && p.mainStreet.image) || '');
  return /^https:\/\/[^\s"<>]+$/.test(u) ? u : '';
}

module.exports = async (res, slug) => {
  let town = null;
  try { town = (await getTowns())[slug]; } catch (e) { /* plain card */ }
  const photo = town ? await mainStreet(slug) : '';
  if (photo) { res.statusCode = 302; res.setHeader('Location', photo); res.setHeader('Cache-Control', 'public, s-maxage=3600'); return res.end(); }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', town ? 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800' : 'public, s-maxage=600');
  res.end(card(town && town.name));
};
module.exports.card = card;
