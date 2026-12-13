'use strict';
// Book goals, three levels and the ready-to-print vote (Dec 4 2026). The numbers come from the database function
// book_progress() (db/2026-12-04-book-goals.sql); this file only draws them.
const { SB, KEY, PROV, esc, page, send } = require('./_shell');
const covers = require('./_covers');

async function rpc(fn, args) {
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(fn + ' ' + r.status);
  return r.json();
}
const progressFor = async (slug) => {
  const [p, cv] = await Promise.all([
    rpc('book_progress', { p_town: slug }).catch(() => null),
    rpc('book_cover_votes', { p_town: slug }).catch(() => null), // null until db/2026-12-12-cover-vote.sql is run
  ]);
  return p && p.levels ? { ...p, covers: cv && 'a' in cv ? cv : null } : null;
};

// Made-up numbers so the vote can be looked at before any town qualifies. Never shown on the live site.
const DEMOS = { vote: { pages: 68, photos: 22, chapters: 6, yes: 2 }, lastcall: { pages: 71, photos: 24, chapters: 6, yes: 5 }, big: { pages: 124, photos: 63, chapters: 8, yes: 5 } };
function demo(p, key) {
  const d = DEMOS[key];
  if (!d || process.env.VERCEL_ENV === 'production') return null;
  const levels = p.levels.map((l) => ({ ...l, have: d.pages, met: d.pages >= l.pages && d.chapters >= l.chapters && d.photos >= l.photos }));
  return { ...p, demo: true, photos: d.photos, chaptersDone: d.chapters, chapters: p.chapters.map((c, i) => ({ ...c, done: i < d.chapters })), mainStreet: 'https://example.invalid/x.jpg', levels,
    level: [...levels].reverse().find((l) => l.met).key, votingOpen: true, yes: d.yes, more: 1, lastCallEnds: d.yes >= 5 ? new Date(Date.now() + 23 * 86400000).toISOString() : null };
}

const nextLevel = (p) => p.levels.find((l) => !l.met) || p.levels[p.levels.length - 1];
const pct = (a, b) => Math.max(0, Math.min(100, Math.round((a / b) * 100)));
const daysLeft = (iso) => Math.max(0, Math.ceil((new Date(iso) - Date.now()) / 86400000));

const CSS = `<style>
.gl{background:var(--card);border:3px solid var(--ink);box-shadow:6px 6px 0 var(--wheat);padding:22px;display:flex;flex-direction:column;gap:14px;max-width:820px}
.gl-bar{height:26px;background:var(--sunk);border:2px solid var(--ink);position:relative;overflow:hidden}
.gl-bar i{display:block;height:100%;background:repeating-linear-gradient(90deg,var(--red) 0 14px,var(--red-2) 14px 17px)}
.gl-big{font:900 clamp(1.6rem,5vw,2.4rem)/1.05 var(--display);text-transform:uppercase}
.gl-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.gl-list li{display:flex;gap:10px}.gl-list li::before{content:"○";color:var(--red);font-weight:700}.gl-list li.ok::before{content:"✓";color:var(--ok)}
.gl-lv{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px}
.gl-lv div{border:2px solid var(--rule);padding:12px}.gl-lv div.ok{border-color:var(--ok);background:#EEF3EA}.gl-lv b{display:block;font:900 1.35rem/1.1 var(--display);text-transform:uppercase}
.gl-vote{border-top:3px dashed var(--ink);padding-top:14px;display:flex;flex-direction:column;gap:12px}
</style>`;

const VOTE_JS = `<script>(function(){var f=document.getElementById("gl-form");if(!f)return;f.addEventListener("submit",function(e){e.preventDefault();var m=document.getElementById("gl-msg"),c=(e.submitter&&e.submitter.value)||"yes";
if(f.getAttribute("data-demo")){m.textContent="This is an example only. Nothing was saved.";return}
if(!f.elements.name.value.trim()||!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(f.elements.email.value.trim())){m.textContent="Please add your name and a real email.";return}
var b={p_town:f.getAttribute("data-town"),p_name:f.elements.name.value,p_email:f.elements.email.value,p_choice:c},k=f.querySelector("input[name=cover]:checked");if(k)b.p_cover=k.value;
m.textContent="Sending…";fetch("${SB}/rest/v1/rpc/cast_book_vote",{method:"POST",headers:{apikey:"${KEY}",Authorization:"Bearer ${KEY}","Content-Type":"application/json"},body:JSON.stringify(b)})
.then(function(r){return r.json()}).then(function(j){if(!j.ok){m.textContent=j.error||"Couldn't save that. Please try again.";return}
document.getElementById("gl-count").textContent=Math.min(j.progress.yes,5)+" of 5 votes";
m.textContent=c==="yes"?"Thank you. Your vote is counted.":"Thank you. Please share what's missing using the button below.";if(c==="more")location.href="/#upload";else if(window.ttConfirm)ttConfirm("Your vote is counted","Thank you.")}).catch(function(){m.textContent="Couldn't send that just now. Please try again in a minute."})})})()</script>`;

function voteBlock(p) {
  if (!p.votingOpen) return '';
  const hard = p.levels[1], done = p.lastCallEnds && daysLeft(p.lastCallEnds) === 0;
  const nudge = p.level === 'book' ? `<p class="notice warn"><b>Print now as a paperback, or keep going:</b> ${Math.max(0, hard.pages - hard.have) ? `${hard.pages - hard.have} more pages` : 'a few more photos or chapters'} unlock hardcover.</p>` : '';
  const head = p.lastCallEnds
    ? (done ? '<h3>The vote has passed</h3><p>The book is waiting for final approval. Voters hear first when pre-orders open.</p>'
      : `<h3>Last call: ${daysLeft(p.lastCallEnds)} days left</h3><p>Five people voted to print. Send anything still missing before the countdown ends. Later additions go into the next revision.</p>`)
    : `<h3>Is this all of ${esc(p.name)}'s history?</h3><p>When 5 people say yes, a 30-day last call begins.</p>`;
  return `<div class="gl-vote" id="vote">${head}<p class="gl-big" id="gl-count">${Math.min(p.yes, 5)} of 5 votes</p>${p.more ? `<p class="small muted">${p.more} said there's more to add.</p>` : ''}${nudge}
${done ? '' : `<form id="gl-form" data-town="${esc(p.town)}"${p.demo ? ' data-demo="1"' : ''} class="stack" novalidate>
<div class="grid2"><div class="field"><label for="gl-name">Your name</label><input type="text" id="gl-name" name="name" autocomplete="name"></div>
<div class="field"><label for="gl-email">Your email</label><input type="email" id="gl-email" name="email" autocomplete="email"><span class="hint">Never shown. One vote per person.</span></div></div>
${covers.picker(p)}
<div class="btns"><button class="btn" type="submit" value="yes">Yes, it's ready to print</button><button class="btn alt" type="submit" value="more">Wait, I have more</button></div>
<p class="msg" id="gl-msg" role="status"></p></form>${VOTE_JS}`}</div>`;
}

function progressSection(p) {
  if (!p) return '';
  const n = nextLevel(p), name = esc(p.name);
  const need = (ok, text) => `<li class="${ok ? 'ok' : ''}"><span>${text}</span></li>`;
  const missing = p.chapters.filter((c) => !c.done).map((c) => c.label);
  const all = p.levels.every((l) => l.met);
  return `<section class="wrap stack" id="goals">${p.demo ? '<p class="notice warn"><b>Example only.</b> These numbers are made up to show how this looks.</p>' : ''}
<h2>${name}'s book: how close are we?</h2>
${covers.samples(p, PROV[p.prov] || p.prov)}
<div class="gl"><p class="gl-big">${all ? 'Big Book reached' : `${n.have} of ${n.pages} pages toward the ${esc(n.label)}`}</p>
<div class="gl-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n.pages}" aria-valuenow="${Math.min(n.have, n.pages)}" aria-label="Pages gathered"><i style="width:${pct(n.have, n.pages)}%"></i></div>
<ul class="gl-list">
${need(!!p.mainStreet, p.mainStreet ? 'Old Main Street photo: found' : `<b>Wanted: an old photo of ${name}'s Main Street</b> for the cover. <a href="/#upload">Send one</a> · <a href="/${esc(p.town)}/book/wanted">Print the poster</a>`)}
${need(n.have >= n.pages, `${n.pages} pages (${Math.max(0, n.pages - n.have)} to go)`)}
${need(p.photos >= n.photos, `${n.photos} photos from people (${p.photos} so far)`)}
${need(p.chaptersDone >= n.chapters, `${n.chapters} of 8 chapters with real history (${p.chaptersDone} so far)${p.chaptersDone < n.chapters && missing.length ? '. Still thin: ' + esc(missing.join(', ')) : ''}`)}
</ul>
<div class="gl-lv">${p.levels.map((l) => `<div class="${l.met ? 'ok' : ''}"><b>${esc(l.label)}</b><span class="small">${l.pages} pages · ${l.chapters} chapters · ${l.photos} photos<br>${{ book: 'Paperback', hardcover: 'Paperback or hardcover', big: 'Family pages, a “Built by” page, Main Street then and now' }[l.key]}</span></div>`).join('')}</div>
<p class="small muted">Everything shared counts: photos, stories, documents and names. History gathered automatically can fill up to 40% of a book; the rest comes from people.</p>
<div class="btns"><a class="btn" href="/#upload">Add to ${name}'s book</a></div>
${voteBlock(p)}</div>${CSS}</section>`;
}

async function closestSection(limit = 6) {
  let list = [];
  try { list = await rpc('books_closest', { p_limit: limit }); } catch (e) { return ''; }
  list = (Array.isArray(list) ? list : []).filter((p) => p && p.levels);
  if (!list.length) return '';
  return `<section class="wrap stack" id="closest"><h2>Towns closest to a book</h2>
<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:16px">${list.map((p) => { const n = nextLevel(p); return `<a class="gl" style="text-decoration:none;color:inherit;padding:16px;gap:8px" href="/${esc(p.town)}/book#goals"><b class="gl-big" style="font-size:1.5rem">${esc(p.name)}</b><span class="gl-bar"><i style="width:${pct(n.have, n.pages)}%"></i></span><span class="small">${n.have} of ${n.pages} pages · ${p.mainStreet ? 'Main Street photo found' : 'Main Street photo wanted'}${p.votingOpen ? ` · <b>${Math.min(p.yes, 5)} of 5 votes</b>` : ''}</span></a>`; }).join('')}</div>
<p class="small muted">A town needs 64 pages for a book, 76 for hardcover and 120 for a Big Book, plus an old Main Street photo.</p>${CSS}</section>`;
}

// Phones open their share menu (Facebook, Messenger, text…). Computers copy the link instead.
const SHARE_JS = `(function(){var b=document.getElementById("share-link"),m=document.getElementById("share-msg");
b.onclick=function(){var u=location.href.split("#")[0];
function show(){m.textContent="Copy this link: "+u}
function copy(){if(!navigator.clipboard)return show();navigator.clipboard.writeText(u).then(function(){m.textContent="Link copied. Paste it into Facebook, a text or an email."},show)}
if(navigator.share)navigator.share({title:document.title,url:u}).catch(function(e){if(e.name!=="AbortError")copy()});else copy()}})();`;

function wantedPage(res, town) {
  const name = esc(town.name);
  const main = `<section class="wrap stack" style="padding-top:22px;text-align:center;align-items:center">
<div class="gl" style="align-items:center;max-width:640px;border-width:6px">
<p class="gl-big" style="font-size:clamp(3rem,13vw,6rem);color:var(--red)">Wanted</p>
<p class="gl-big">An old photo of Main Street<br>${name}, ${esc(PROV[town.prov] || town.prov)}</p>
<p>It could be on the cover of ${name}'s history book. Check the albums, the shoeboxes and the museum drawer.</p>
<p>A clear phone photo of the picture is a fine first step.</p>
<p style="font-weight:700;font-size:1.25rem">towntales.ca/${esc(town.slug)}</p></div>
<div class="btns noprint"><button class="btn" onclick="print()">Print this poster</button><button class="btn alt" type="button" id="share-link">Share this link</button><a class="btn alt" href="/#upload">Send a photo</a></div>
<p class="noprint" id="share-msg" role="status"></p><script>${SHARE_JS}</script>
<style>@media print{header,footer,.noprint{display:none!important}}</style>${CSS}</section>`;
  send(res, 200, page({ title: `Wanted: old ${town.name} Main Street photo | TownTales`, desc: `Help find an old photo of ${town.name}'s Main Street for the town's history book.`, main, noindex: true }), 'public, s-maxage=3600');
}

module.exports = { progressFor, progressSection, closestSection, wantedPage, demo, nextLevel };
