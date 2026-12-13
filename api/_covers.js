'use strict';
// The three sample book covers (Dec 12 2026) people choose between in the ready-to-print vote.
// A = heritage cloth, B = mounted photo, C = modern band. Sizes are in cqw so a cover scales with its column.
const { esc } = require('./_shell');

const NAMES = { a: 'Heritage', b: 'Family album', c: 'Modern' };
const u = (px) => (px / 6.12).toFixed(2) + 'cqw'; // drawn on a 612 x 792 page
// Shrink long town names so they stay on the page.
const fit = (name, max, width, perChar) => u(Math.min(max, Math.floor(width / (Math.max(1, name.length) * perChar))));

function photoBox(photo, height) {
  return photo ? `<img src="${esc(photo)}" alt="" loading="lazy" style="width:100%;height:${u(height)};object-fit:cover;display:block">`
    : `<div style="height:${u(height)};display:flex;align-items:center;justify-content:center;background:#b9ab8e;color:#2a241a;font-size:${u(24)}">Main Street photo</div>`;
}

function art(key, name, prov, photo) {
  const N = esc(name), P = esc(prov.toUpperCase());
  if (key === 'a') return `<div class="cv-pg" style="background:#1f3a33;color:#f1e8d2;padding:${u(22)};font-family:'EB Garamond',serif"><div style="height:100%;border:1px solid #c6a35a;padding:${u(34)} ${u(34)};display:flex;flex-direction:column;align-items:center">
<span style="font-size:${u(17)};letter-spacing:.3em">A TOWNTALES HISTORY</span><span style="margin-top:${u(34)};font-family:'Libre Caslon Display',serif;font-size:${fit(name, 88, 470, .78)};line-height:1;text-transform:uppercase">${N}</span>
<div style="margin-top:${u(52)};width:${u(420)};background:#f1e8d2;padding:${u(12)}">${photoBox(photo, 290)}</div><span style="margin-top:auto;font-size:${u(18)};letter-spacing:.25em;color:#d8bc7c">${P}</span></div></div>`;
  if (key === 'b') return `<div class="cv-pg" style="background:#efe7d4;color:#241d14;font-family:'EB Garamond',serif;border-left:${u(34)} solid #7d2f22;padding:${u(58)} ${u(46)} ${u(40)};display:flex;flex-direction:column;align-items:center">
<span style="font-size:${u(17)};letter-spacing:.3em;color:#7d2f22">${P}</span><span style="margin-top:${u(28)};font-family:'Playfair Display',serif;font-weight:700;font-size:${fit(name, 86, 470, .62)};line-height:1">${N}</span>
<div style="margin-top:${u(70)};width:100%;background:#fffdf7;padding:${u(14)};box-shadow:0 ${u(8)} ${u(22)} rgba(36,29,20,.28)">${photoBox(photo, 310)}<div style="margin-top:${u(9)};font-style:italic;font-size:${u(18)}">Main Street</div></div>
<span style="margin-top:auto;font-size:${u(16)};letter-spacing:.3em;color:#7d2f22">TOWNTALES</span></div>`;
  return `<div class="cv-pg" style="background:#16263a;color:#f4eee0;font-family:'Source Serif 4',serif;display:flex;flex-direction:column;align-items:center">
<span style="margin-top:${u(52)};font-size:${u(16)};letter-spacing:.35em;color:#e0b765">A TOWNTALES HISTORY</span><span style="margin-top:${u(36)};font-family:'Oswald',sans-serif;font-size:${fit(name, 112, 520, .62)};line-height:1;letter-spacing:.06em;text-transform:uppercase">${N}</span>
<div style="margin-top:${u(70)};width:100%;border-top:${u(6)} solid #e0b765;border-bottom:${u(6)} solid #e0b765">${photoBox(photo, 330)}</div>
<span style="margin-top:${u(60)};font-size:${u(20)};letter-spacing:.25em;color:#e0b765">${P}</span><span style="margin-top:${u(14)};font-size:${u(30)};font-style:italic">Our story, our people</span></div>`;
}

const CSS = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=EB+Garamond:ital@0;1&family=Libre+Caslon+Display&family=Playfair+Display:wght@700&family=Oswald&family=Source+Serif+4:ital@0;1&display=swap">
<style>.cv-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:20px;max-width:820px}.cv-grid figure{margin:0}
.cv-box{container-type:inline-size;box-shadow:0 8px 18px rgba(30,41,48,.3)}.cv-pg{aspect-ratio:612/792;width:100%;overflow:hidden;text-align:center;box-sizing:border-box}.cv-pg *{box-sizing:border-box}
.cv-grid figcaption{margin-top:8px}.cv-pick{border:0;padding:0;margin:0;display:flex;flex-wrap:wrap;gap:16px}.cv-pick legend{font-weight:700;padding:0;margin-bottom:6px}</style>`;

// p = a town's book progress. p.covers = vote counts { a, b, c, locked } from book_cover_votes().
function samples(p, prov) {
  const c = p.covers || {};
  const photo = p.demo ? '' : p.mainStreet;
  const figs = Object.keys(NAMES).map((k) => `<figure><div class="cv-box">${art(k, p.name, prov, photo)}</div><figcaption><b>${k.toUpperCase()}. ${NAMES[k]}</b>${p.covers && p.votingOpen ? ` · <span data-cv="${k}">${Number(c[k]) || 0}</span> picked it` : ''}${c.locked === k ? ' · <b>Chosen</b>' : ''}</figcaption></figure>`).join('');
  const line = c.locked ? `The town chose cover ${c.locked.toUpperCase()}.`
    : p.votingOpen ? 'Pick your favourite when you vote below. A tie goes to the earlier letter.'
    : 'Which one do you like? Picking opens with the ready-to-print vote.';
  return `<h3>Sample covers</h3><p>${line}</p><div class="cv-grid">${figs}</div>${CSS}`;
}

// The radio buttons inside the vote form. Left out until the database can store the choice.
function picker(p) {
  if (!p.covers || p.covers.locked) return '';
  return `<fieldset class="cv-pick"><legend>Which cover do you like best?</legend>${Object.keys(NAMES).map((k) => `<label><input type="radio" name="cover" value="${k}"> ${k.toUpperCase()}. ${NAMES[k]}</label>`).join('')}</fieldset>`;
}

module.exports = { samples, picker, NAMES };
