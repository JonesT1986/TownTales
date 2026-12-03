// Family trees (Dec 4 2026).
//   /<town>/tree            → published trees for the town + "build yours"
//   /<town>/tree/new        → builder form (free; a volunteer checks every tree before it is public)
//   /<town>/tree/<ft_…>     → one published tree
// Switched on with FAMILY_TREES=1 (set it after db/2026-12-04-family-trees.sql is applied).
// Built only from what the family supplied; linked people point at their remembrance record (and headstone photo, if any).
// Living people show a first name and birth year only (the database enforces it too).
const { SITE, PROV, esc, q, page, send, notFound } = require('./_shell');
const CSS = require('./_tree-css');

const yearOf = (s) => { const m = String(s || '').match(/\b(1[5-9]\d\d|20\d\d)\b/); return m ? +m[1] : null; };

// Couples (a person and their spouse) are one unit; a child points at either parent.
function buildForest(people) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const uf = {};
  const find = (x) => { if (uf[x] === undefined || uf[x] === x) return (uf[x] = x); return (uf[x] = find(uf[x])); };
  people.forEach((p) => { if (p.spouse && byId.has(p.spouse)) { const a = find(p.id), b = find(p.spouse); if (a !== b) uf[a] = b; } });
  const units = new Map();
  people.forEach((p) => { const r = find(p.id); if (!units.has(r)) units.set(r, { id: r, members: [] }); units.get(r).members.push(p); });
  units.forEach((u) => {
    const wp = u.members.find((m) => m.parent && byId.has(m.parent));
    u.parentUnit = wp ? find(wp.parent) : null;
    if (u.parentUnit === u.id) u.parentUnit = null;
  });
  const kids = new Map();
  units.forEach((u) => { if (u.parentUnit) { if (!kids.has(u.parentUnit)) kids.set(u.parentUnit, []); kids.get(u.parentUnit).push(u); } });
  const order = (a, b) => (Math.min(...a.members.map((m) => m.born || 9999)) - Math.min(...b.members.map((m) => m.born || 9999)));
  kids.forEach((v) => v.sort(order));
  const roots = [...units.values()].filter((u) => !u.parentUnit).sort(order);
  return { units, kids, roots };
}

function nodeHtml(p, town, info) {
  const m = p.memorial ? info.mem[p.memorial] : null;
  const name = m ? m.name : p.name;
  const born = p.born || (m && yearOf(m.birth_date_label)), died = p.died || (m && yearOf(m.death_date_label));
  const span = p.living ? (born ? `b. ${born}` : '') : (born || died ? `${born || '?'} – ${died || '?'}` : '');
  const photo = m && info.photo[m.id];
  const hon = m && info.honour[m.id];
  const cem = m && (m.cemetery_name || info.cem[m.cemetery_id]);
  const inner = `${photo ? `<img class="ph" src="${esc(photo.url)}" alt="${photo.kind === 'headstone' ? 'Headstone of ' : 'Photo of '}${esc(name)}" loading="lazy">` : ''}<b>${esc(name)}</b>${span ? `<span>${esc(span)}</span>` : ''}${hon ? '<i class="star">★ Honour Page</i>' : (cem ? `<i>${esc(cem)}</i>` : '')}`;
  const cls = ['p', hon ? 'hp' : '', p.living ? 'liv' : ''].filter(Boolean).join(' ');
  return m
    ? `<div class="${cls}"><a href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}" title="${photo ? 'See their record and photo' : 'See their record'}">${inner}</a></div>`
    : `<div class="${cls}">${inner}</div>`;
}

function renderTree(people, town, info) {
  const { units, kids, roots } = buildForest(people);
  const seen = new Set();
  const unit = (u) => {
    if (seen.has(u.id)) return '';
    seen.add(u.id);
    const pair = `<div class="pair">${u.members.slice(0, 3).map((p) => nodeHtml(p, town, info)).join('<div class="amp"></div>')}</div>`;
    const ch = (kids.get(u.id) || []).map(unit).join('');
    return `<li>${pair}${ch ? `<ul>${ch}</ul>` : ''}</li>`;
  };
  let html = roots.map((r) => `<div class="ft"><ul>${unit(r)}</ul></div>`).join('');
  // Anything left (a loop in the data) is shown on its own rather than lost.
  units.forEach((u) => { if (!seen.has(u.id)) html += `<div class="ft"><ul>${unit(u)}</ul></div>`; });
  return html;
}

const off = (res) => notFound(res, 'Family trees are not open just yet.');

async function viewPage(res, town, id) {
  const rows = await q(`family_trees?id=eq.${encodeURIComponent(id)}&town=eq.${encodeURIComponent(town.slug)}&status=eq.published&select=*`);
  const t = rows[0];
  if (!t) return notFound(res, 'This family tree may be waiting for review, or the link may be mistyped.');
  const people = Array.isArray(t.people) ? t.people : [];
  const memIds = [...new Set(people.map((p) => p.memorial).filter(Boolean))];
  const info = { mem: {}, photo: {}, honour: {}, cem: {} };
  if (memIds.length) {
    const list = memIds.map(encodeURIComponent).join(',');
    const [mems, photos, hons, cems] = await Promise.all([
      q(`memorials?id=in.(${list})&status=eq.published&select=id,name,birth_date_label,death_date_label,cemetery_id,cemetery_name`, { all: true }).catch(() => []),
      q(`memorial_photos?memorial_id=in.(${list})&status=eq.published&select=memorial_id,url,kind`, { all: true }).catch(() => []),
      q(`honour_pages?memorial_id=in.(${list})&status=eq.published&select=memorial_id,tier`, { all: true }).catch(() => q(`honour_pages?memorial_id=in.(${list})&status=eq.published&select=memorial_id`, { all: true }).catch(() => [])),
      q(`cemeteries?town=eq.${encodeURIComponent(town.slug)}&select=id,name`, { all: true }).catch(() => []),
    ]);
    const want = new Set(memIds);
    mems.filter((m) => want.has(m.id)).forEach((m) => { info.mem[m.id] = m; });
    // a headstone photo is the one worth checking; otherwise any photo
    photos.filter((x) => want.has(x.memorial_id)).sort((a, b) => (a.kind === 'headstone' ? 0 : 1) - (b.kind === 'headstone' ? 0 : 1)).forEach((x) => { if (!info.photo[x.memorial_id]) info.photo[x.memorial_id] = x; });
    hons.filter((x) => want.has(x.memorial_id)).forEach((x) => { info.honour[x.memorial_id] = x; });
    cems.forEach((c) => { info.cem[c.id] = c.name; });
  }
  const canPrint = Object.values(info.honour).some((h) => !h.tier || h.tier === 'full' || h.tier === 'bundle');
  const prov = PROV[town.prov] || town.prov;
  const main = `<style>${CSS}</style><section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a> › <a href="/${esc(town.slug)}">${esc(town.name)}</a> › <a href="/${esc(town.slug)}/tree">Family trees</a></p>
<p class="eyebrow">Family tree · ${esc(town.name)}, ${esc(prov)}</p>
<h1>${esc(t.title)}</h1>
<p class="lede">Shown as the family told it to us${t.placed_by ? `, placed by ${esc(t.placed_by)}` : ''}. Tap anyone who rests in our records to see their page and photo. Living relatives are shown by first name only.</p>
<div class="ft-scroll" tabindex="0" aria-label="Family tree, scrolls sideways on small screens">${renderTree(people, town, info)}</div>
<p class="small muted ft-noprint">On a phone, swipe sideways to see the whole tree.</p>
<div class="btns">${canPrint ? '<button class="btn" type="button" onclick="window.print()">Print or save as a poster PDF</button>' : ''}<a class="btn alt" href="/${esc(town.slug)}/tree/new">Build your family's tree</a></div>
<p class="small muted ft-noprint">Something wrong or missing? <a href="/contact">Tell us</a> and paste this page's address.</p>
</section>`;
  send(res, 200, page({
    title: `${t.title} — family tree, ${town.name}, ${prov} | TownTales`,
    desc: `The ${t.title} family tree for ${town.name}, ${prov}, linked to cemetery records.`,
    canonical: `${SITE}/${town.slug}/tree/${t.id}`, main, noindex: true,
  }), 'public, s-maxage=600');
}

async function indexPage(res, town) {
  const rows = await q(`family_trees?town=eq.${encodeURIComponent(town.slug)}&status=eq.published&select=id,title,placed_by,published_at&order=published_at.desc`, { all: true }).catch(() => []);
  const main = `<section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a> › <a href="/${esc(town.slug)}">${esc(town.name)}</a> › Family trees</p>
<h1>Family trees in ${esc(town.name)}</h1>
<p class="lede">Branching trees built by local families and linked to the cemetery records. Free to add. A volunteer checks each one first.</p>
${rows.length ? `<ul class="rm-names">${rows.map((r) => `<li><a href="/${esc(town.slug)}/tree/${esc(r.id)}"><b class="rm-name">${esc(r.title)}</b></a>${r.placed_by ? `<span class="rm-meta">Placed by ${esc(r.placed_by)}</span>` : ''}</li>`).join('')}</ul>` : '<div class="empty">No family trees here yet. Be the first.</div>'}
<div class="btns"><a class="btn" href="/${esc(town.slug)}/tree/new">Build your family's tree</a><a class="btn alt" href="/family-tree-example">See an example</a></div>
</section>`;
  send(res, 200, page({ title: `Family trees in ${town.name} | TownTales`, desc: `Family trees for ${town.name}, linked to cemetery records.`, canonical: `${SITE}/${town.slug}/tree`, main, noindex: rows.length === 0 }), 'public, s-maxage=600');
}

// The tree form, for building (/tree/new) and for editing from the private link (/edit/ft_…, edit=true).
function treeForm({ town, person, edit, editId }) {
  const who = edit ? '' : `<div class="grid2"><div class="field"><label for="tf-name">Your name</label><input type="text" id="tf-name" name="name" required autocomplete="name"></div>
<div class="field"><label for="tf-rel">How are you related? <span class="hint">(optional)</span></label><input type="text" id="tf-rel" name="rel" maxlength="80"></div></div>
<div class="field"><label for="tf-email">Your email</label><input type="email" id="tf-email" name="email" required autocomplete="email"><span class="hint">Never shown. We email you when the tree is live, with a private link to edit it.</span></div>
<label class="hn-check"><input type="checkbox" name="ok" required> This is my family (or I have the family's blessing), and everyone shown who is still living is happy to be included.</label>`;
  return `<form class="formbox hn-form" data-tt-treeform data-town="${esc(town || '')}" data-person="${esc(person || '')}"${edit ? ` data-edit="${esc(editId)}"` : ''} novalidate>
<div class="grid2"><div class="field"><label for="tf-title">Tree title</label><input type="text" id="tf-title" name="title" maxlength="120" placeholder="e.g. The Anderson family" required></div>
<div class="field"><label for="tf-by">Placed by <span class="hint">(optional)</span></label><input type="text" id="tf-by" name="by" maxlength="200" placeholder="e.g. The Anderson family"></div></div>
<div id="tf-rows"></div>
<p><button class="btn alt" type="button" id="tf-add">+ Add another person</button> <span class="small muted" id="tf-count"></span></p>
<p class="small">Living people are shown by <b>first name and birth year only</b>. Leave out anyone who'd rather not be on it.</p>
${who}
<p class="err" id="tf-err" role="alert"></p>
<button class="btn" type="submit">${edit ? 'Save changes' : 'Send the tree for checking'}</button>
<div id="tf-done"></div>
</form>`;
}

function newPage(res, town, person) {
  const main = `<style>${CSS}</style><section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a> › <a href="/${esc(town.slug)}">${esc(town.name)}</a> › <a href="/${esc(town.slug)}/tree">Family trees</a> › Build</p>
<p class="eyebrow">Family tree</p><h1>Build your family's tree</h1>
<p class="lede">Add the people you know, then say who is whose child and who is married to whom. If someone rests in ${esc(town.name)}'s records, link them so visitors can see their page and headstone photo. It's free, and a volunteer checks it before it goes up.</p>
${treeForm({ town: town.slug, person })}</section>`;
  send(res, 200, page({ title: `Build a family tree — ${town.name} | TownTales`, desc: `Build a family tree for ${town.name}.`, canonical: `${SITE}/${town.slug}/tree/new`, main, noindex: true }), 'private, no-store');
}

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (process.env.FAMILY_TREES !== '1') return off(res);
  const slug = String(url.searchParams.get('slug') || '').toLowerCase();
  const id = url.searchParams.get('id');
  try {
    const towns = await q(`towns?slug=eq.${encodeURIComponent(slug)}&hidden=eq.false&select=slug,name,prov`);
    const town = towns[0];
    if (!town) return notFound(res, "We don't have a town at that address.");
    if (!id) return await indexPage(res, town);
    if (id === 'new') return newPage(res, town, String(url.searchParams.get('person') || '').replace(/[^A-Za-z0-9._-]/g, '').slice(0, 60));
    if (!/^ft_[a-f0-9]{24}$/.test(id)) return notFound(res, 'That family tree address looks mistyped.');
    return await viewPage(res, town, id);
  } catch (e) {
    console.error('tree failed', slug, id, e && e.message);
    res.statusCode = 503; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end('Please try again in a minute.');
  }
};
module.exports.buildForest = buildForest;
module.exports.treeForm = treeForm;
