// Cemetery & Remembrance pages, fully server-rendered.
//   /<town>/remembrance             → the town's cemeteries and everyone remembered there (searchable)
//   /<town>/remembrance/<memorial>  → one person's permanent page (printed QR plaques point here: never change this URL)
//   /<town>/remembrance/<memorial>/honour        → Honour Page order form (photos + life story, paid once via Stripe)
//   /<town>/remembrance/<memorial>?certificate=1 → printable certificate for an honoured person
//   /honour/thanks                               → where Stripe sends people after paying
//   /donate/thanks                               → where Stripe sends people after a donation (kept here to stay under the function limit)
const { SITE, SB, KEY, PROV, PROV_SLUG, esc, q, page, send, notFound, payNote } = require('./_shell');

const hpay = require('./_honour-pay'), { stripeReady } = require('./_bookprice');

// Honour Pages show when HONOUR_PAYMENT_LINK is set in Vercel (kept only as the on/off switch) and Stripe is connected.
// The price is in _honour-pay.js, which is also what Stripe charges. HONOUR_PRICE in Vercel is no longer used.
function honourCfg() {
  const link = String(process.env.HONOUR_PAYMENT_LINK || '').trim();
  return {
    link: link && stripeReady() ? '/honour/checkout' : '',
    price: hpay.PRICE,
  };
}
// Call a database function with the public key (returns one JSON value, not rows).
async function rpcGet(fn, args) {
  const qs = new URLSearchParams(args).toString();
  const r = await fetch(`${SB}/rest/v1/rpc/${fn}?${qs}`, { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } });
  if (!r.ok) throw new Error('rpc ' + fn + ' ' + r.status);
  return r.json();
}
const paras = (t) => String(t || '').split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${esc(x).replace(/\n/g, '<br>')}</p>`).join('');
const firstName = (name) => { const n = String(name || '').trim(); return n.includes(',') ? (n.split(',')[1] || '').trim().split(/\s+/)[0] || n : n.split(/\s+/)[0]; };
const monthYear = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'America/Regina' }); };
const NOSTORE = 'private, no-store';

const TIER = {
  documented: { label: 'Verified', cls: 'rm-ver', note: 'Taken from a documentary source, such as a cemetery record, register or published history.' },
  community: { label: 'Community Memory', cls: 'rm-mem', note: 'Shared by family or community members from their own knowledge. Not yet matched to a documentary record.' },
};
const tierOf = (t) => TIER[t] || TIER.documented;
const pill = (t) => `<span class="rm-pill ${tierOf(t).cls}">${esc(tierOf(t).label)}</span>`;
const SUFFIX = /^(jr|sr|ii|iii|iv)\.?$/i;

// Sort key: surname first, the way cemetery indexes are read. "Smith, John" and "John Smith" both file under S.
function surnameKey(name) {
  const n = String(name || '').trim();
  if (n.includes(',')) return n.toLowerCase();
  const w = n.split(/\s+/).filter(Boolean);
  while (w.length > 1 && SUFFIX.test(w[w.length - 1])) w.pop();
  const last = w.pop() || '';
  return (last + ', ' + w.join(' ')).toLowerCase();
}
const initial = (name) => {
  const c = surnameKey(name).normalize('NFKD').replace(/[^a-z]/g, '').charAt(0).toUpperCase();
  return c || '#';
};
const fullName = (m) => esc(m.name) + (m.maiden_name ? ` <span class="rm-nee">(née ${esc(m.maiden_name)})</span>` : '');
const plainName = (m) => m.name + (m.maiden_name ? ` (née ${m.maiden_name})` : '');
const dates = (m) => {
  const b = m.birth_date_label, d = m.death_date_label;
  if (b && d) return `${b} – ${d}`;
  if (b) return `Born ${b}`;
  if (d) return `Died ${d}`;
  return '';
};
const srcHtml = (source, url) => {
  if (!source && !url) return '';
  const u = /^https?:\/\//i.test(String(url || '')) ? url : '';
  return `<p class="rm-src"><b>Source:</b> ${esc(source || u)}${u ? ` · <a href="${esc(u)}" rel="nofollow noopener" target="_blank">View source</a>` : ''}</p>`;
};
const cemName = (m, cems) => (cems.find((c) => c.id === m.cemetery_id) || {}).name || m.cemetery_name || '';

// Dec 6 2026: a memorial page goes to Google only once it has approved content (photo, Honour Page, or a
// real biography: see db/2026-12-06-memorial-has-content.sql). Name-and-dates pages stay live for families
// and QR plaques but are noindex,follow and left out of the sitemap. Bad imported ids (150+ chars) never index.
const indexable = (m, h, photo, contribs = []) => String(m.id).length <= 150 && (m.has_content === true || !!h || !!photo || contribs.length > 0);

// Dec 29 2026: search engines read tens of thousands of memorial pages a day, and each one asked the database
// for the same town, cemetery and surname lists again. Keep those answers for 5 minutes in this server's memory.
// Only good, non-empty answers are kept (a failure or "nothing found" is asked again), and the store is capped.
const KEEP_MS = 5 * 60 * 1000, KEEP_MAX = 2000;
const kept = new Map();
async function remember(path, opts) {
  const hit = kept.get(path);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.rows;
  const rows = await q(path, opts);
  kept.delete(path);
  if (rows.length) {
    if (kept.size >= KEEP_MAX) kept.delete(kept.keys().next().value); // drop the oldest
    kept.set(path, { at: Date.now(), rows });
  }
  return rows;
}

async function loadTown(slug) {
  const rows = await remember(`towns?slug=eq.${encodeURIComponent(slug)}&hidden=eq.false&select=slug,name,prov`);
  return rows[0] || null;
}

function crumbs(town, last) {
  const prov = PROV[town.prov] || town.prov;
  return `<p class="crumbs"><a href="/">TownTales</a> › <a href="/province/${esc(PROV_SLUG[town.prov] || '')}">${esc(prov)}</a> › <a href="/${esc(town.slug)}">${esc(town.name)}</a> › ${last}</p>`;
}

function cemeteryCard(c, count) {
  const aka = Array.isArray(c.aka) ? c.aka.filter(Boolean) : [];
  const bits = [];
  if (c.location_desc) bits.push(`<dt>Where</dt><dd>${esc(c.location_desc)}</dd>`);
  if (c.affiliation) bits.push(`<dt>Affiliation</dt><dd>${esc(c.affiliation)}</dd>`);
  if (c.status && c.status !== 'unknown') bits.push(`<dt>Status</dt><dd>${esc(c.status.charAt(0).toUpperCase() + c.status.slice(1))}</dd>`);
  if (c.managed_by) bits.push(`<dt>Cared for by</dt><dd>${esc(c.managed_by)}</dd>`);
  return `<div class="rm-cem" id="cem-${esc(c.id)}"><h3>${esc(c.name)}</h3>` +
    (aka.length ? `<p class="small muted">Also known as ${aka.map(esc).join(', ')}</p>` : '') +
    (bits.length ? `<dl class="kv">${bits.join('')}</dl>` : '') +
    `<p class="small">${count === 1 ? '1 person' : count + ' people'} remembered here${count ? ` · <a href="?c=${encodeURIComponent(c.id)}#names" rel="nofollow">Show only this cemetery</a>` : ''}</p>` +
    srcHtml(c.source, c.source_url) + '</div>';
}

function memForm(town, cems) {
  return `<section class="wrap stack rm-add" id="add">
<h2>Add someone from your family</h2>
<p>Know someone who rests in or near ${esc(town.name)} but isn't listed? Add them here. A volunteer checks every entry before it appears, and it's shown as <b>Community Memory</b> with you named as the source. Once you've sent it, you can add their photos and life story.</p>
<div class="notice info rm-people-only"><b>Remembrance is for people only.</b><p>This form is for a person: a burial or a family record. Have a newspaper clipping, an old photo, a story or a document instead? <a href="/${esc(town.slug)}/archive#clip">Share it in the ${esc(town.name)} archive</a>.</p></div>
<form class="formbox" data-tt-memform data-town="${esc(town.slug)}"${honourCfg().link ? ' data-honour="1"' : ''} novalidate>
<div class="grid2">
<div class="field"><label for="mf-name">Their full name</label><input type="text" id="mf-name" name="name" required autocomplete="off"></div>
<div class="field"><label for="mf-maiden">Maiden name <span class="hint">(if any)</span></label><input type="text" id="mf-maiden" name="maiden" autocomplete="off"></div>
</div>
<div class="grid2">
<div class="field"><label for="mf-bd">Born <span class="hint">(as you know it: "1910", "March 3, 1910", "about 1880")</span></label><input type="text" id="mf-bd" name="bd"></div>
<div class="field"><label for="mf-bp">Where they were born</label><input type="text" id="mf-bp" name="bp"></div>
</div>
<div class="grid2">
<div class="field"><label for="mf-dd">Died</label><input type="text" id="mf-dd" name="dd"></div>
<div class="field"><label for="mf-dp">Where they died</label><input type="text" id="mf-dp" name="dp"></div>
</div>
${cems.length ? `<div class="field"><label for="mf-cem">Cemetery</label><select id="mf-cem" name="cem"><option value="">Not sure</option>${cems.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}<option value="__other">Another cemetery (type its name)</option></select></div>` : ''}
<div class="field" id="mf-cemname-box"${cems.length ? ' hidden' : ''}><label for="mf-cemname">Cemetery name <span class="hint">(leave blank if you're not sure)</span></label><input type="text" id="mf-cemname" name="cemname" maxlength="120" autocomplete="off" placeholder="e.g. St. Andrew's Cemetery"></div>
<div class="field"><label for="mf-note">A few words about them <span class="hint">(optional, shown on their page)</span></label><textarea id="mf-note" name="note" maxlength="1500" placeholder="e.g. Farmed north of town for 40 years. Sang in the church choir."></textarea></div>
<div class="field"><label for="mf-src">How do you know this?</label><input type="text" id="mf-src" name="src" required placeholder="e.g. My grandmother; family Bible; the headstone; funeral card"><span class="hint">This is shown as the source.</span></div>
<div class="grid2">
<div class="field"><label for="mf-sname">Your name</label><input type="text" id="mf-sname" name="sname" required autocomplete="name"><span class="hint">Shown as the source.</span></div>
<div class="field"><label for="mf-rel">Your relationship to them</label><input type="text" id="mf-rel" name="rel" placeholder="e.g. Granddaughter"></div>
</div>
<div class="field"><label for="mf-email">Your email</label><input type="email" id="mf-email" name="email" required autocomplete="email"><span class="hint">Never shown. Only used if we have a question.</span></div>
<label class="hn-check"><input type="checkbox" name="mkt"> Email me about my town&#39;s book and new TownTales products.</label>
<p class="err" id="mf-err" role="alert"></p>
<button class="btn" type="submit">Send for review</button>
</form>
<div id="mf-done" role="status"></div>
</section>`;
}

async function indexPage(req, res, town, url) {
  // Nov 23 2026: never load every name (Moose Jaw alone has 31,000+). With no search, show 20 people picked
  // at random on each visit; a search or cemetery filter runs in the database (up to 200 matches shown).
  const s = encodeURIComponent(town.slug);
  const fq = String(url.searchParams.get('q') || '').trim().slice(0, 80);
  const fc = String(url.searchParams.get('c') || '').trim().slice(0, 120);
  const filtered = !!(fq || fc);
  const [cems, summary, hon, found, stories] = await Promise.all([
    q(`cemeteries?town=eq.${s}&select=*&order=name`),
    rpcGet('memorials_summary', { p_town: town.slug }),
    q(`honour_pages?town=eq.${s}&status=eq.published&select=memorial_id`, { all: true }).catch(() => []),
    filtered
      ? rpcGet('memorials_search', { p_town: town.slug, p_q: fq, p_cem: fc, p_limit: 200 })
      : rpcGet('memorials_sample', { p_town: town.slug, p_n: 20 }).then((rows) => ({ total: rows.length, rows })),
    // Every page with photos or a life story, always listed (these are the pages in the sitemap; this is their
    // permanent link from the indexed town page). Unfiltered view only.
    filtered ? [] : q(`memorials?town=eq.${s}&status=eq.published&has_content=eq.true&select=id,name,maiden_name,birth_date_label,death_date_label,cemetery_id,cemetery_name,tier&order=name`, { all: true, timeout: 8000 }).catch(() => []),
  ]);
  const honoured = new Set(hon.map((h) => h.memorial_id));
  const prov = PROV[town.prov] || town.prov;
  const total = Number(summary && summary.total) || 0;
  const count = (summary && summary.by_cemetery) || {};
  const shown = (found.rows || []).slice().sort((a, b) => surnameKey(a.name).localeCompare(surnameKey(b.name)) || String(a.birth_date_label || '').localeCompare(String(b.birth_date_label || '')));
  const mems = { length: total }; // the rest of the page only needs the total

  const groups = {};
  for (const m of shown) (groups[initial(m.name)] = groups[initial(m.name)] || []).push(m);
  const letters = Object.keys(groups).sort();
  const row = (m) => {
    const cn = cemName(m, cems);
    const d = dates(m);
    return `<li><a href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}"><b class="rm-name">${fullName(m)}</b></a>` +
      `<span class="rm-meta">${d ? esc(d) : '<span class="muted">Dates not recorded</span>'}${cn ? ' · ' + esc(cn) : ''}</span>${honoured.has(m.id) ? '<span class="hn-badge">Honour Page</span>' : ''}${pill(m.tier)}</li>`;
  };
  const n = (v) => Number(v).toLocaleString('en-CA');
  const statusLine = filtered
    ? (found.total ? `Found ${n(found.total)} ${found.total === 1 ? 'name' : 'names'}${found.total > shown.length ? `. Showing the first ${n(shown.length)}; add more of the name to narrow it down` : ''}. <a href="?#names">Clear the search</a>` : `No names match that search. <a href="?#names">Clear the search</a>`)
    : `${shown.length === total ? `All ${n(total)} ${total === 1 ? 'name' : 'names'}, by surname.` : `${n(shown.length)} of ${n(total)} names, picked at random. Search above for anyone by name, or <a href="?#names">show another ${n(shown.length)}</a>.`}`;
  const intro = mems.length
    ? `<p class="lede">${mems.length === 1 ? 'One person is' : mems.length.toLocaleString('en-CA') + ' people are'} remembered here${cems.length ? `, across ${cems.length === 1 ? 'one cemetery' : cems.length + ' cemeteries'}` : ''}. Every name carries its source.</p>`
    : `<p class="lede">No names have been added for ${esc(town.name)} yet. If your family has someone resting here, you can be the first to add them.</p>`;

  const main = `<section class="wrap stack rm" style="padding-top:22px">
${crumbs(town, 'Cemetery &amp; Remembrance')}
<p class="eyebrow">Cemetery &amp; Remembrance</p>
<h1>Remembering the people of ${esc(town.name)}</h1>
${intro}
<div class="rm-legend"><p>${pill('documented')} ${esc(TIER.documented.note)}</p><p>${pill('community')} ${esc(TIER.community.note)}</p></div>
<div class="btns"><a class="btn" href="/${esc(town.slug)}/remembrance/add">Add a family member</a><a class="btn alt" href="/#fam-new~${esc(town.slug)}" rel="nofollow">Start my family tree</a><a class="btn alt" href="/${esc(town.slug)}">Back to ${esc(town.name)}'s history</a></div>
</section>
${stories.length ? `<section class="wrap stack" id="stories"><h2>Life stories and photos</h2>
<p class="small muted">${stories.length === 1 ? 'One person here has' : n(stories.length) + ' people here have'} a page with a life story or photos.</p>
<ul class="rm-names">${stories.slice().sort((a, b) => surnameKey(a.name).localeCompare(surnameKey(b.name))).map(row).join('')}</ul></section>` : ''}
${cems.length ? `<section class="wrap stack"><h2>${cems.length === 1 ? 'The cemetery' : 'The cemeteries'}</h2><div class="rm-cems">${cems.map((c) => cemeteryCard(c, count[c.id] || 0)).join('')}</div></section>` : ''}
${mems.length ? `<section class="wrap stack" id="names"><h2>Names</h2>
<form class="filters rm-filter" method="get" action="#names" role="search">
<div class="field"><label for="rm-q">Search by name</label><input type="search" id="rm-q" name="q" value="${esc(fq)}" placeholder="e.g. Anderson" autocomplete="off"></div>
${cems.length > 1 ? `<div class="field"><label for="rm-c">Cemetery</label><select id="rm-c" name="c"><option value="">All cemeteries</option>${cems.map((c) => `<option value="${esc(c.id)}"${c.id === fc ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>` : ''}
<div class="field rm-go"><button class="btn" type="submit">Search</button></div>
</form>
<p class="small muted" id="rm-count" role="status">${statusLine}</p>
${fq && shown.length ? '<p class="notice info">Is this your family? Tap a name to see their page and start a family tree with them.</p>' : ''}
${filtered && letters.length > 3 ? `<nav class="rm-az" aria-label="Jump to a letter">${letters.map((l) => `<a href="#l-${esc(l)}">${esc(l)}</a>`).join('')}</nav>` : ''}
<div id="rm-list">${!filtered ? (shown.length ? `<ul class="rm-names">${shown.map(row).join('')}</ul>` : '') : letters.map((l) => `<div class="rm-group" id="l-${esc(l)}"><h3 class="rm-letter">${esc(l)}</h3><ul class="rm-names">${groups[l].map(row).join('')}</ul></div>`).join('') || '<div class="empty">No names match that search.</div>'}</div>
</section>` : ''}
<section class="wrap stack"><div class="notice info"><b>Someone missing?</b><p>Add a family member who rests in or near ${esc(town.name)}. A volunteer checks every entry, and you're credited as the source.</p><div class="btns"><a class="btn" href="/${esc(town.slug)}/remembrance/add">Add a family member</a></div></div></section>`;

  const canonical = `${SITE}/${town.slug}/remembrance`;
  const html = page({
    title: `${town.name}, ${prov} Cemetery & Remembrance — ${mems.length ? mems.length.toLocaleString('en-CA') + ' names' : 'Burials and family records'} | TownTales`,
    desc: `Search the cemeteries of ${town.name}, ${prov}: ${mems.length ? mems.length.toLocaleString('en-CA') + ' people remembered' : 'burial records and family memories'}, with birth and death dates as recorded and the source for every entry.`,
    canonical, main, noindex: !!(fq || fc),
    ld: [{
      '@context': 'https://schema.org', '@type': 'CollectionPage', url: canonical,
      name: `${town.name}, ${prov} Cemetery & Remembrance`,
      about: { '@type': 'Place', name: `${town.name}, ${prov}` },
      breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'TownTales', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: town.name, item: `${SITE}/${town.slug}` },
        { '@type': 'ListItem', position: 3, name: 'Cemetery & Remembrance', item: canonical },
      ] },
    }],
  });
  // The random 20 change on every visit, so that version is never cached; searches are.
  send(res, 200, html, filtered ? 'public, s-maxage=900, stale-while-revalidate=86400' : NOSTORE);
}

// The family form on its own page: /<town>/remembrance/add
async function addPage(req, res, town) {
  const cems = await q(`cemeteries?town=eq.${encodeURIComponent(town.slug)}&select=id,name&order=name`).catch(() => []);
  const prov = PROV[town.prov] || town.prov;
  const main = `<section class="wrap stack rm" style="padding-top:22px">
${crumbs(town, `<a href="/${esc(town.slug)}/remembrance">Cemetery &amp; Remembrance</a> › Add a family member`)}
<p class="eyebrow">Cemetery &amp; Remembrance</p>
<h1>Add a family member</h1>
<div class="btns"><a class="btn alt" href="/${esc(town.slug)}/remembrance">Back to everyone remembered in ${esc(town.name)}</a></div>
</section>
${memForm(town, cems)}`;
  send(res, 200, page({
    title: `Add a family member — ${town.name}, ${prov} Cemetery & Remembrance | TownTales`,
    desc: `Add someone from your family who rests in or near ${town.name}, ${prov}. Checked by a volunteer and credited to you.`,
    canonical: `${SITE}/${town.slug}/remembrance/add`, main, noindex: true,
  }), NOSTORE);
}

function honourSection(m, h, town) {
  const photos = Array.isArray(h.photos) ? h.photos.filter((p) => p && /^(https:\/\/|\/honour-example\/)/.test(p.url)) : [];
  const when = monthYear(h.published_at);
  // One cover photo; tapping it (or the button) opens the rest full screen (towntales-extra.js, ttPhotos). Without scripts the button unfolds them.
  const fig = (p) => `<figure><img src="${esc(p.url)}" alt="${esc(p.caption || 'Photo of ' + m.name)}" data-cap="${esc(p.caption || '')}" loading="${p === photos[0] ? 'eager' : 'lazy'}">${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`;
  return `<section class="hn-page stack" aria-label="Honour Page">
${photos.length ? `<div class="hn-photos" data-tt-gal>${photos.slice(0, 1).map(fig).join('')}${photos.length > 1 ? `<details class="hn-rest"><summary>See all ${photos.length} photos</summary><div class="hn-grid">${photos.slice(1).map(fig).join('')}</div></details>` : ''}</div>` : ''}
${h.story ? `<div class="hn-story"><h2>${esc(firstName(m.name))}'s story</h2>${paras(h.story)}</div>` : ''}
<p class="hn-placed">${h.placed_by ? `Placed by ${esc(h.placed_by)}` : 'Placed by family'}${when ? ` · ${esc(when)}` : ''}</p>
<div class="btns"><a class="btn alt" href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}?certificate=1" rel="nofollow">Print the certificate</a></div>
</section>`;
}

function honourOffer(m, town, cfg) {
  const fn = esc(firstName(m.name));
  return `<aside class="hn-offer" id="honour">
<p class="eyebrow">Honour Page</p>
<h2>Tell ${fn}'s story</h2>
<p>A lasting page in ${fn}'s memory: their whole life in one place, for family and for everyone in ${esc(town.name)} who knew them. It stays at this address, so you can share it at a service or a reunion.</p>
<ul class="hn-list"><li>Their life story, in your words</li><li>Up to 5 photos of them through the years</li><li>Links to up to 3 YouTube or Vimeo videos</li><li>A certificate to print and frame</li><li>"Placed by" your family</li></ul>
<p><b>${esc(cfg.price)}, one time.</b> No subscription. It also helps keep TownTales free for every town.</p>
<div class="btns"><a class="btn" href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}/honour">Honour ${fn}</a><a class="btn alt" href="/honour-example">See an example</a></div>
</aside>`;
}

// "Is this your family?" near the top of every page (Dec 30 2026): the way into family trees.
// If the person is already on a published tree, that family comes first.
const NOT_A_NAME = /^\W*(baby|infant|child|twins?|son|daughter|stillborn|unknown|unnamed|mrs?|miss|dr|rev|sister|brother|father|mother)\b/i;
function treeBox(m, town, trees) {
  // "Baby", "Mrs." and bare initials are not first names: those pages say "them".
  const f = firstName(m.name), plain = f.replace(/\W/g, '').length < 2 || NOT_A_NAME.test(f), fn = plain ? 'them' : esc(f), start = `/#fam-new~${esc(town.slug)}~${encodeURIComponent(m.id)}`;
  // Saved copies of this page can be a day old, so a visitor's browser asks for the trees itself (wireTreeBox in towntales-extra.js).
  const live = ` data-tt-treebox="${esc(m.id)}" data-start="${start}" data-first="${plain ? '' : fn}"`;
  if (trees.length) return `<aside class="rm-tree" aria-label="Family tree"${live}><h2>${plain ? 'This' : fn + "'s"} family is on TownTales</h2>${trees.map((x) => `<p><a href="/#fam-${esc(x.slug)}"><b>${esc(x.title)}</b></a>${x.owner_name ? `, built by ${esc(x.owner_name)}` : ''}</p>`).join('')}<p>Related? Open the tree to see how you connect.</p><p class="small"><a href="${start}" rel="nofollow">Add ${fn} to my own family tree</a></p></aside>`;
  return `<aside class="rm-tree" aria-label="Family tree"${live}><h2>Is this your family?</h2><p>Start a family tree with ${fn}, so other relatives can find you.</p><div class="btns"><a class="btn" href="${start}" rel="nofollow">Start my tree with ${fn}</a></div><p class="small">Free, and no account needed to start. Already have a tree? This adds ${fn} to it.</p></aside>`;
}

// The empty frame at the top of a page with no photo yet (Dec 22 2026).
function photoFrame(m, town, cfg) {
  const fn = esc(firstName(m.name) || 'this person');
  return `<div class="rm-frame"><a class="rm-frame-in" href="#create"><span aria-hidden="true">＋</span><b>Add ${fn}'s photo</b><i>Free</i></a>
<div class="stack" style="gap:8px"><p><b>Do you have a picture of ${fn}?</b> The first photo is free.</p>${cfg.link ? `<p>Have more to share? An <a href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}/honour">Honour Page</a> holds up to 5 photos, video links and ${fn}'s life story, with a certificate to print. ${esc(cfg.price)}, one time. <a href="/honour-example">See an example</a>.</p>` : ''}</div></div>`;
}

// One free photo per person (portrait or headstone), reviewed before it shows. Honour Pages add up to 5 more.
function freePhoto(m, town, ph, cfg) {
  if (!ph) return '';
  return `<figure class="rm-photo"><img src="${esc(ph.url)}" alt="${ph.kind === 'headstone' ? 'Headstone of ' : 'Photo of '}${esc(plainName(m))}" loading="lazy">
<figcaption>${ph.caption ? esc(ph.caption) + '<br>' : ''}<span class="small muted">Photo shared by ${esc(ph.shared_by)}${ph.relation ? ', ' + esc(ph.relation) : ''}</span>${cfg.link ? `<br><a class="small" href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}/honour">Add more photos and their story with an Honour Page</a>` : ''}</figcaption></figure>`;
}

// Free, reviewed additions (Dec 6 2026): a short biography and family connections. Approved ones show here.
const BIO_MIN = 80, BIO_MAX = 500, FAM_MAX = 250;
function byline(c) {
  return `<p class="small muted rm-by">Shared by ${esc(c.contributor_name)}${c.relationship ? ', ' + esc(c.relationship) : ''}${c.source ? ` · Source: ${esc(c.source)}` : ''}</p>`;
}
function contribSections(m, contribs) {
  const bio = contribs.find((c) => c.kind === 'bio'), fam = contribs.find((c) => c.kind === 'family');
  return (bio ? `<section class="rm-bio stack" aria-label="Biography"><h2>About ${esc(firstName(m.name))}</h2>${paras(bio.body)}${byline(bio)}</section>` : '') +
    (fam ? `<section class="rm-family stack" aria-label="Family"><h2>Family</h2>${paras(fam.body)}${byline(fam)}</section>` : '');
}

// Video links (Dec 6 2026). YouTube and Vimeo show our stored thumbnail and only load the player when pressed
// (towntales-extra.js, [data-tt-video]); other sites are a plain link. Videos never make a page indexable.
const VIDEO_MAX = 3;
function videoEmbed(v) {
  if (v.video_provider === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(v.video_id || '')) {
    return { embed: `https://www.youtube-nocookie.com/embed/${v.video_id}?autoplay=1&rel=0`, site: 'YouTube' };
  }
  const vm = v.video_provider === 'vimeo' && /^(\d{5,12})(?:\/([0-9a-f]{6,20}))?$/.exec(v.video_id || '');
  if (vm) return { embed: `https://player.vimeo.com/video/${vm[1]}?autoplay=1&dnt=1${vm[2] ? '&h=' + vm[2] : ''}`, site: 'Vimeo' };
  return null;
}
function hostOf(u) {
  try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.hostname.replace(/^www\./, '') : ''; } catch { return ''; }
}
function videoSection(m, videos) {
  const items = videos.map((v) => {
    const host = hostOf(v.body);
    if (!host) return '';
    const by = `<span class="small muted">Shared by ${esc(v.contributor_name)}${v.relationship ? ', ' + esc(v.relationship) : ''}</span>`;
    const e = videoEmbed(v);
    if (e) {
      const title = v.video_title || `Video for ${plainName(m)}`;
      return `<figure class="rm-video"><button type="button" class="rm-vplay" data-tt-video="${esc(e.embed)}" data-title="${esc(title)}" aria-label="Play video: ${esc(title)}">${v.video_thumb ? `<img src="${esc(v.video_thumb)}" alt="" loading="lazy">` : ''}<span class="rm-vicon" aria-hidden="true"></span></button>
<figcaption><b>${esc(title)}</b><br>${by} · <a class="small" href="${esc(v.body)}" rel="nofollow ugc noopener" target="_blank">Watch on ${e.site}</a></figcaption></figure>`;
    }
    return `<p class="rm-vlink"><a href="${esc(v.body)}" rel="nofollow ugc noopener" target="_blank">${esc(v.video_title || 'Watch the tribute video')}</a> <span class="small muted">on ${esc(host)}</span><br>${by}</p>`;
  }).filter(Boolean);
  return items.length ? `<section class="rm-videos stack" aria-labelledby="rm-videos-h"><h2 id="rm-videos-h">${items.length > 1 ? 'Videos' : 'Video'}</h2>${items.join('\n')}</section>` : '';
}

// "Create this page" (no content yet) / "Add to this page": biography, family connections and the free photo,
// in one form. Everything is reviewed first; the sender gets a status code.
function createForm(m, town, { hasPhoto, hasContent, cfg }) {
  const fn = esc(firstName(m.name) || 'them');
  const honourUrl = `/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}/honour`;
  const what = hasPhoto ? 'a short biography and family connections' : 'a photo, a short biography and family connections';
  return `<details class="rm-create" id="create"${hasContent ? '' : ' open'}>
<summary><span class="btn">${hasContent ? `Add to ${fn}'s page` : hasPhoto ? 'Add a few words' : `Add ${fn}'s photo`}</span> <span class="small muted">${hasContent ? 'Free' : hasPhoto ? 'Free' : 'Free, no account needed'}</span></summary>
${hasContent ? '' : `<p>This page only has ${fn}'s name and dates so far. If you knew ${fn}, or have family records, you can add ${what}. We check everything before it appears.</p>`}
<form class="formbox stack" data-tt-mempage data-mem="${esc(m.id)}" novalidate style="max-width:680px;margin-top:10px">
${hasPhoto ? '' : `<div class="field"><label for="cp-file">Choose a photo <span class="hint">(a phone picture of an old photo is fine)</span></label><input type="file" id="cp-file" name="file" accept="image/jpeg,image/png,image/webp"><div id="cp-prev"></div></div>
<div class="grid2"><div class="field"><label for="cp-kind">What is the photo?</label><select id="cp-kind" name="kind"><option value="portrait">A photo of ${fn}</option><option value="headstone">Their headstone</option><option value="other">Something else</option></select></div>
<div class="field"><label for="cp-cap">Caption <span class="hint">(optional)</span></label><input type="text" id="cp-cap" name="caption" maxlength="200" placeholder="e.g. On the farm, about 1940"></div></div>`}
<div class="grid2"><div class="field"><label for="cp-name">Your name</label><input type="text" id="cp-name" name="name" required autocomplete="name"><span class="hint">Shown as "Shared by".</span></div>
<div class="field"><label for="cp-rel">How are you related? <span class="hint">(optional)</span></label><input type="text" id="cp-rel" name="rel" maxlength="80" placeholder="e.g. granddaughter"></div></div>
<div class="field"><label for="cp-email">Your email</label><input type="email" id="cp-email" name="email" required autocomplete="email"><span class="hint">Never shown. Only so we can reach you about this page.</span></div>
<div class="field"><label for="cp-bio">A short biography <span class="hint">(${BIO_MIN}–${BIO_MAX} characters)</span></label><textarea id="cp-bio" name="bio" maxlength="${BIO_MAX}" rows="5" placeholder="e.g. Born here in 1902, ran the general store on Main Street for forty years and raised five children. Sang bass in the church choir and never missed a ball game."></textarea><span class="hint" id="cp-bio-n" aria-live="polite">0 / ${BIO_MAX}</span>${cfg.link ? `<span class="hint">For a full life story and more photos, there's the <a href="${honourUrl}">Honour Page</a>.</span>` : ''}</div>
<div class="field"><label for="cp-fam">Family connections <span class="hint">(optional, up to ${FAM_MAX} characters)</span></label><textarea id="cp-fam" name="family" maxlength="${FAM_MAX}" rows="3" placeholder="e.g. Son of John and Mary Anderson. Married Annie Kerr in 1910. Children: Robert, Margaret and James."></textarea><span class="hint">Someone in the family missing from TownTales? <a href="/${esc(town.slug)}/remembrance/add">Add them as a family member</a>.</span></div>
${cfg.link ? `<p class="hint">Want to add a video? Video links come with the <a href="${honourUrl}">Honour Page</a> (${esc(cfg.price)}, one time).</p>` : ''}
<div class="field"><label for="cp-src">How do you know this? <span class="hint">(source or credit)</span></label><input type="text" id="cp-src" name="source" maxlength="300" placeholder="e.g. Family memory; obituary in the ${esc(town.name)} paper, 1952"></div>
<label class="hn-check"><input type="checkbox" name="ok" required> I'm family or knew ${fn}, and I have the right to share what I'm sending.</label>
<label class="hn-check"><input type="checkbox" name="mkt"> Email me about my town&#39;s book and new TownTales products.</label>
<p class="err" id="cp-err" role="alert"></p><button class="btn" type="submit">Send for review</button>
<p class="small muted">We look at everything before it goes up, usually within a few days.${hasPhoto ? '' : ' Each person can have one free photo.'}</p>
</form><div id="cp-done" role="status"></div></details>`;
}

// "Keep going" links under a memorial (Dec 8 2026): same last name, same cemetery. Never breaks the page.
async function keepGoing(m, town, cem) {
  const words = String(m.name || '').replace(/\([^)]*\)|"[^"]*"/g, ' ').replace(/,?\s+(jr|sr|ii|iii|iv)\.?$/i, '').trim().split(/\s+/);
  const last = words.length > 1 ? words[words.length - 1].replace(/[^A-Za-zÀ-ÿ'-]/g, '') : '';
  const base = 'memorials?status=eq.published&select=id,town,name,birth_date_label,death_date_label';
  const named = last.length > 1 ? `&name=ilike.${encodeURIComponent('* ' + last)}` : '';
  const none = () => [];
  const [here, near, away] = await Promise.all([
    // asks for one extra, then leaves this person out, so everyone with the surname shares the same answer
    named ? remember(`${base}&town=eq.${encodeURIComponent(town.slug)}${named}&order=name,id&limit=9`).then((r) => r.filter((x) => x.id !== m.id).slice(0, 8)).catch(none) : [],
    m.cemetery_id ? q(`${base}&cemetery_id=eq.${encodeURIComponent(m.cemetery_id)}&name=gt.${encodeURIComponent(m.name)}&order=name&limit=5`).catch(none) : [],
    named ? remember(`${base}&town=neq.${encodeURIComponent(town.slug)}${named}&order=has_content.desc&limit=6`, { timeout: 2500 }).catch(none) : [],
  ]);
  const townName = (s) => String(s).replace(/-[a-z]{2}$/, '').replace(/(^|-)([a-z])/g, (x, a, b) => (a ? ' ' : '') + b.toUpperCase());
  const list = (title, rows, showTown) => rows.length ? `<h3>${esc(title)}</h3><ul>${rows.map((r) => `<li><a href="/${esc(r.town)}/remembrance/${encodeURIComponent(r.id)}">${esc(r.name)}</a>${showTown ? ` <span class="muted">${esc(townName(r.town))}</span>` : ''}</li>`).join('')}</ul>` : '';
  const out = list(`Others named ${last} in ${town.name}`, here) + list(cem ? `Also at ${cem.name}` : 'Also in this cemetery', near) + list(`${last} in other towns`, away, true);
  return out ? `<div class="rm-keep"><h2>Keep going</h2>${out}</div>` : '';
}

// Everyone who is both on a remembrance page and on a published family tree. remember() doesn't keep an empty list or a failure, and this must, or every page view would ask again.
let treeRows = { at: 0, rows: [] };
async function treeList() {
  if (Date.now() - treeRows.at < KEEP_MS) return treeRows.rows;
  treeRows = { at: Date.now(), rows: treeRows.rows };
  const rows = await q('rpc/memorial_trees', { timeout: 2500 }).catch(() => treeRows.rows);
  treeRows.rows = Array.isArray(rows) ? rows : [];
  return treeRows.rows;
}

async function memorialPage(req, res, town, id, url) {
  let freePhotoRow = null, contribs = [];
  const [rows, hrows] = await Promise.all([
    q(`memorials?id=eq.${encodeURIComponent(id)}&town=eq.${encodeURIComponent(town.slug)}&status=eq.published&select=*`),
    q(`honour_pages?memorial_id=eq.${encodeURIComponent(id)}&status=eq.published&select=story,photos,placed_by,published_at&limit=1`).catch(() => []),
    q(`memorial_photos?memorial_id=eq.${encodeURIComponent(id)}&status=eq.published&select=url,caption,kind,shared_by,relation&limit=1`).catch(() => []),
    q(`memorial_contributions?memorial_id=eq.${encodeURIComponent(id)}&status=eq.published&select=kind,body,contributor_name,relationship,source,video_provider,video_id,video_title,video_thumb&order=reviewed_at.asc`).catch(() => []),
  ]).then(([a, b, c, d]) => { freePhotoRow = c[0] || null; contribs = d; return [a, b]; });
  const m = rows[0];
  if (!m) { // merged into the family's page for the same person? old links go there
    const to = await q(`rpc/memorial_merged_to?p_id=${encodeURIComponent(id)}`).then((r) => r[0], () => null);
    if (typeof to === 'string' && to) { res.statusCode = 301; res.setHeader('Location', `/${town.slug}/remembrance/${encodeURIComponent(to)}`); return res.end(); }
    return notFound(res, 'This remembrance record may be waiting for review, or the link may be mistyped.');
  }
  const h = hrows[0] || null;
  const cems = m.cemetery_id ? await remember(`cemeteries?id=eq.${encodeURIComponent(m.cemetery_id)}&select=*`) : [];
  const cem = cems[0] || null;
  const cn = cem ? cem.name : (m.cemetery_name || '');
  const prov = PROV[town.prov] || town.prov;
  const pageUrl = `${SITE}/${town.slug}/remembrance/${encodeURIComponent(m.id)}`;
  if (h && url.searchParams.get('certificate')) return certificatePage(res, m, h, town, cn, pageUrl);
  const cfg = honourCfg();
  const t = tierOf(m.tier);
  const facts = [];
  if (m.birth_date_label || m.birth_place) facts.push(`<dt>Born</dt><dd>${esc([m.birth_date_label, m.birth_place].filter(Boolean).join(', '))}</dd>`);
  if (m.death_date_label || m.death_place) facts.push(`<dt>Died</dt><dd>${esc([m.death_date_label, m.death_place].filter(Boolean).join(', '))}</dd>`);
  if (cn) facts.push(`<dt>Resting place</dt><dd>${cem ? `<a href="/${esc(town.slug)}/remembrance?c=${encodeURIComponent(cem.id)}#names" rel="nofollow">${esc(cn)}</a>` : esc(cn)}${cem && cem.location_desc ? `<br><span class="small muted">${esc(cem.location_desc)}</span>` : ''}</dd>`);
  const d = dates(m);
  const videos = contribs.filter((c) => c.kind === 'video').slice(0, VIDEO_MAX);
  contribs = contribs.filter((c) => c.kind === 'bio' || c.kind === 'family'); // only words count as content
  const hasContent = indexable(m, h, freePhotoRow, contribs);
  const bio = contribs.find((c) => c.kind === 'bio');
  const more = await keepGoing(m, town, cem);
  // Trees this person is on, so relatives can find the family. Shared list, kept a few minutes; the page works without it.
  const trees = (await treeList()).filter((x) => x && x.memorial_id === m.id).slice(0, 5);

  const main = `<section class="wrap stack rm rm-person" style="padding-top:22px">
${crumbs(town, `<a href="/${esc(town.slug)}/remembrance">Cemetery &amp; Remembrance</a>`)}
<p class="eyebrow">In memory of</p>
<h1 class="rm-title">${fullName(m)}</h1>
${d ? `<p class="rm-dates">${esc(d)}</p>` : ''}
${h ? honourSection(m, h, town) : ''}
${h || freePhotoRow ? '' : treeBox(m, town, trees)}
${!h ? freePhoto(m, town, freePhotoRow, cfg) || photoFrame(m, town, cfg) : ''}
${h || freePhotoRow ? treeBox(m, town, trees) : ''}
${contribSections(m, contribs)}
${videoSection(m, videos)}
<div class="rm-card">
${facts.length ? `<dl class="kv rm-facts">${facts.join('')}</dl>` : '<p class="muted">No dates or places have been recorded yet.</p>'}
${m.note ? `<p class="rm-note">${esc(m.note)}</p>` : ''}
<div class="stack" style="gap:6px"><p>${pill(m.tier)}</p><p class="small">${esc(t.note)}</p></div>
${srcHtml(m.source, m.source_url)}
</div>
<p class="small muted">Dates and places are shown exactly as the source records them.</p>
${createForm(m, town, { hasPhoto: !!(h || freePhotoRow), hasContent, cfg })}
${!h && cfg.link ? honourOffer(m, town, cfg) : ''}
${more}
<div class="btns"><a class="btn alt" href="/${esc(town.slug)}/remembrance/add">Add a family member</a><a class="btn alt" href="/${esc(town.slug)}/remembrance">Everyone remembered in ${esc(town.name)}</a></div>
<div class="rm-fix small"><div class="tt-r-row"><button type="button" class="btn sm alt" data-tt-report="${esc('Memorial: ' + m.name + ', ' + town.name)}" data-tt-town="${esc(town.slug)}" data-tt-link="${esc(pageUrl)}">Something wrong?</button></div>
<noscript><p>Something wrong or missing? <a href="/#corrections">Tell us</a>.</p></noscript>
<div class="rm-copyrow"><code class="rm-url">${esc(pageUrl)}</code><button type="button" class="btn sm alt" data-copy-url="${esc(pageUrl)}">Copy address</button></div>
<p class="rm-copied" role="status" aria-live="polite"></p></div>
</section>`;

  const story = (h && h.story) || (bio && bio.body) || '';
  const desc = story
    ? `${plainName(m)}${d ? ' (' + d + ')' : ''}, ${town.name}, ${prov}. ${String(story).replace(/\s+/g, ' ').slice(0, 140)}…`
    : `${plainName(m)}${d ? ' (' + d + ')' : ''}${cn ? ', resting at ' + cn : ''}, ${town.name}, ${prov}. ${t.label} record with source.`;
  const person = { '@type': 'Person', name: m.name };
  if (m.maiden_name) person.additionalName = m.maiden_name;
  if (m.birth_place) person.birthPlace = { '@type': 'Place', name: m.birth_place };
  if (m.death_place) person.deathPlace = { '@type': 'Place', name: m.death_place };
  if (h && h.photos && h.photos[0]) person.image = h.photos[0].url;
  else if (freePhotoRow) person.image = freePhotoRow.url;
  const html = page({
    title: `${plainName(m)}${d ? ' (' + d + ')' : ''} — ${cn ? cn + ', ' : ''}${town.name}, ${prov} | TownTales`,
    desc, canonical: pageUrl, main, robots: hasContent ? 'index,follow' : 'noindex,follow',
    ld: [{
      '@context': 'https://schema.org', '@type': 'WebPage', url: pageUrl, name: `In memory of ${plainName(m)}`, about: person,
      breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'TownTales', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: town.name, item: `${SITE}/${town.slug}` },
        { '@type': 'ListItem', position: 3, name: 'Cemetery & Remembrance', item: `${SITE}/${town.slug}/remembrance` },
        { '@type': 'ListItem', position: 4, name: m.name, item: pageUrl },
      ] },
    }],
  });
  send(res, 200, html, 'public, s-maxage=600, stale-while-revalidate=86400');
}

// A one-page certificate the family can print or save as PDF. Standalone (no site header/footer).
function certificatePage(res, m, h, town, cn, pageUrl) {
  const prov = PROV[town.prov] || town.prov;
  const d = dates(m);
  const born = [m.birth_date_label, m.birth_place].filter(Boolean).join(', ');
  const died = [m.death_date_label, m.death_place].filter(Boolean).join(', ');
  const photo = Array.isArray(h.photos) && h.photos[0] && /^(https:\/\/|\/honour-example\/)/.test(h.photos[0].url) ? h.photos[0].url : '';
  const html = `<!doctype html><html lang="en-CA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Certificate — ${esc(plainName(m))} | TownTales</title><meta name="robots" content="noindex">
<style>
@page{size:letter;margin:0.5in}
*{box-sizing:border-box}body{margin:0;background:#EDE6D8;font-family:Georgia,"Times New Roman",serif;color:#2B2118}
.bar{max-width:8in;margin:16px auto;display:flex;gap:10px;justify-content:center;flex-wrap:wrap;font:16px/1.3 system-ui,sans-serif}
.bar button,.bar a{font:inherit;padding:12px 18px;border:2px solid #2B2118;background:#FFF8EC;color:#2B2118;text-decoration:none;cursor:pointer;border-radius:3px}
.bar button{background:#2B2118;color:#FFF8EC}
.cert{max-width:7.5in;margin:0 auto 24px;background:#FFFDF7;border:3px double #7A5A2E;outline:10px solid #FFFDF7;box-shadow:0 0 0 12px #C9A86A, 0 6px 24px rgba(0,0,0,.15);padding:.55in .6in;text-align:center}
.k{letter-spacing:.22em;text-transform:uppercase;font-size:13px;color:#7A5A2E}
h1{font-size:40px;line-height:1.1;margin:.18in 0 .06in}
.dates{font-size:20px;color:#7A2E22;margin:0 0 .18in}
.ph{width:2.1in;height:2.6in;object-fit:cover;border:1px solid #C9A86A;padding:4px;background:#fff;margin:.05in auto .18in;display:block}
.rule{width:40%;margin:.14in auto;border:0;border-top:1px solid #C9A86A}
.f{font-size:16px;line-height:1.6;margin:.04in 0}
.by{font-size:18px;font-style:italic;margin-top:.2in}
.u{font:12px/1.4 system-ui,sans-serif;color:#5C4F3F;margin-top:.24in;word-break:break-all}
.brand{font:700 13px/1 system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#7A5A2E;margin-top:.12in}
@media print{body{background:#fff}.bar{display:none}.cert{box-shadow:none;outline:none;border:8px double #7A5A2E;margin:0 auto;min-height:9.7in;display:flex;flex-direction:column;justify-content:center}.cert>*{margin-left:auto;margin-right:auto}}
</style></head><body>
<div class="bar"><button onclick="window.print()">Print or save as PDF</button><a href="${esc(pageUrl)}">Back to ${esc(firstName(m.name))}'s page</a></div>
<div class="cert">
<p class="k">In loving memory of</p>
<h1>${fullName(m)}</h1>
${d ? `<p class="dates">${esc(d)}</p>` : ''}
${photo ? `<img class="ph" src="${esc(photo)}" alt="">` : ''}
<hr class="rule">
${born ? `<p class="f">Born ${esc(born)}</p>` : ''}
${died ? `<p class="f">Died ${esc(died)}</p>` : ''}
${cn ? `<p class="f">Resting at ${esc(cn)}</p>` : ''}
<p class="f">${esc(town.name)}, ${esc(prov)}</p>
<hr class="rule">
<p class="by">Remembered and honoured by ${esc(h.placed_by || 'family')}${monthYear(h.published_at) ? ', ' + esc(monthYear(h.published_at)) : ''}</p>
<p class="u">Their story lives at<br>${esc(pageUrl)}</p>
<p class="brand">TownTales · Every town has a story. Let's keep it.</p>
</div></body></html>`;
  send(res, 200, html, 'public, s-maxage=600');
}

// Order form: /<town>/remembrance/<id>/honour. Works for records still waiting for review (just submitted by the family).
async function honourFormPage(req, res, town, id) {
  const cfg = honourCfg();
  const tg = await rpcGet('honour_target', { p_id: id });
  if (!tg || !tg.id || tg.town !== town.slug) return notFound(res, 'We couldn\'t find that person. The link may be mistyped.');
  const back = `/${esc(town.slug)}/remembrance${tg.status === 'published' ? '/' + encodeURIComponent(tg.id) : ''}`;
  const fn = esc(firstName(tg.name));
  const d = dates(tg);
  let body;
  if (tg.honoured) {
    body = `<div class="rm-ok"><p>${esc(tg.name)} already has an Honour Page.</p><p><a href="${back}">See it here</a></p></div>`;
  } else if (!cfg.link) {
    body = `<div class="pv-soon"><p>Honour Pages aren't open just yet. Please check back soon, or <a href="/contact">send us a note</a> and we'll let you know.</p></div>`;
  } else {
    body = `${tg.status === 'pending' ? `<p class="notice info">We're still checking ${fn}'s record. Your Honour Page goes live together with it.</p>` : ''}
<form class="formbox hn-form" data-tt-honourform data-mem="${esc(tg.id)}" data-link="${esc(cfg.link)}" novalidate>
<div class="field"><label for="hn-story">${fn}'s story</label><textarea id="hn-story" name="story" maxlength="6000" rows="9" placeholder="Where they grew up, who they married, the work they did, what people remember about them."></textarea><span class="hint">Plain words are perfect. Leave a blank line between paragraphs.</span></div>
<div class="field"><label for="hn-files">Photos <span class="hint">(up to 5)</span></label><input type="file" id="hn-files" name="files" accept="image/*" multiple data-cam-max="5"><span class="hint">The first photo is shown largest and goes on the certificate.</span><div class="hn-prev" id="hn-prev"></div></div>
<div class="field"><label for="hn-v1">Video links <span class="hint">(optional, up to 3)</span></label>
<input type="url" id="hn-v1" name="video1" inputmode="url" placeholder="Paste a YouTube or Vimeo link">
<input type="url" name="video2" inputmode="url" placeholder="Another video link (optional)" aria-label="Second video link">
<input type="url" name="video3" inputmode="url" placeholder="Another video link (optional)" aria-label="Third video link">
<span class="hint">Have a video on your phone? Open the YouTube app, upload it and choose <b>Unlisted</b> (only people with the link can see it). Then tap <b>Share</b>, <b>Copy link</b>, and paste it here. Videos are checked by a volunteer before they show.</span></div>
<div class="field"><label for="hn-by">Placed by</label><input type="text" id="hn-by" name="by" maxlength="200" placeholder="e.g. The Anderson family"><span class="hint">Shown on the page as "Placed by …".</span></div>
<div class="grid2">
<div class="field"><label for="hn-name">Your name</label><input type="text" id="hn-name" name="name" required autocomplete="name"></div>
<div class="field"><label for="hn-rel">Your relationship to ${fn}</label><input type="text" id="hn-rel" name="rel" placeholder="e.g. Grandson"></div>
</div>
<div class="field"><label for="hn-email">Your email</label><input type="email" id="hn-email" name="email" required autocomplete="email"><span class="hint">Never shown. For your receipt, and we'll email you when the page is live.</span></div>
<label class="hn-check"><input type="checkbox" name="ok" required> I'm family (or have the family's blessing), and I have the right to share these photos and words.</label>
<label class="hn-check"><input type="checkbox" name="mkt"> Email me about my town&#39;s book and new TownTales products.</label>
<p class="small">Next you'll pay <b>${esc(cfg.price)}</b> securely with Stripe. A volunteer looks over every Honour Page before it goes live, usually within 2 days. If we can't publish it, you get a full refund.</p>
<p class="err" id="hn-err" role="alert"></p>
<button class="btn" type="submit">Continue to payment</button>
${payNote('')}
</form>`;
  }
  const main = `<section class="wrap stack rm rm-person" style="padding-top:22px">
${crumbs(town, `<a href="/${esc(town.slug)}/remembrance">Cemetery &amp; Remembrance</a>`)}
<p class="eyebrow">Honour Page</p>
<h1>Honour ${esc(tg.name)}</h1>
${d ? `<p class="rm-dates">${esc(d)}</p>` : ''}
<p class="lede">Add photos, videos and their life story to ${fn}'s permanent page on TownTales, with a certificate to print for the family. <a href="/honour-example">See an example first</a>.</p>
${body}
<p><a href="${back}">← Back</a></p>
</section>`;
  const html = page({ title: `Honour ${tg.name} | TownTales`, desc: `Add photos and a life story to ${tg.name}'s permanent remembrance page.`, main, noindex: true });
  send(res, 200, html, NOSTORE);
}

function thanksPage(res) {
  const main = `<section class="wrap stack" style="padding-top:28px">
<p class="eyebrow">Honour Page</p>
<h1>Thank you</h1>
<div class="rm-ok"><p>Your payment went through, and Stripe has emailed you a receipt.</p>
<p>A volunteer will look over the Honour Page, usually within 2 days, and we'll email you when it's live. If anything needs changing, we'll get in touch first.</p></div>
<p>Questions? Email <a href="mailto:towntalesinfo@gmail.com">towntalesinfo@gmail.com</a>.</p>
<p><a class="btn alt" href="/#towns">Back to TownTales</a></p>
</section>`;
  send(res, 200, page({ title: 'Thank you | TownTales', desc: 'Thank you for honouring your family on TownTales.', main, noindex: true }), NOSTORE);
}

function donateThanksPage(res) {
  const main = `<section class="wrap stack" style="padding-top:28px">
<p class="eyebrow">Donate</p>
<h1>Thank you</h1>
<div class="rm-ok"><p>Your gift went through, and Stripe has emailed you a receipt.</p>
<p>It goes straight into keeping TownTales online and digging up more of each town's history. We're grateful you're part of it.</p>
<p>Asked to be recognized? Your name appears on <a href="/donors">our donors page</a> once we've checked it, usually within a few days.</p>
<p>Gave monthly? You can cancel or update your card anytime from the link in your Stripe receipt email.</p></div>
<p>Questions? Email <a href="mailto:towntalesinfo@gmail.com">towntalesinfo@gmail.com</a>.</p>
<p><a class="btn alt" href="/#towns">Back to TownTales</a></p>
</section>`;
  send(res, 200, page({ title: 'Thank you | TownTales', desc: 'Thank you for supporting TownTales.', main, noindex: true }), NOSTORE);
}

// /honour-example: a finished Honour Page for a made-up person (the Lindgrens from the sample book), with drawings instead of photos.
const EX = {
  m: { id: 'example', name: 'Elsie Lindgren', birth_date_label: '1911', death_date_label: '1994' },
  town: { slug: 'example', name: 'a small prairie town', prov: 'SK' },
  h: { placed_by: 'The Lindgren family (example)', published_at: '2026-12-22T12:00:00Z',
    story: "Elsie was born in the farmhouse her father built, the third of five children. She walked two miles to school, drove a team at ten, and could back a grain truck better than any of her brothers.\n\nShe married Nils in 1934, with the whole district at the hall and her mother's saskatoon pies on every table. They farmed through the dry years and raised four children.\n\nPeople remember her kitchen: the coffee always on, a deck of cards on the windowsill, and a chair for whoever came to the door.",
    photos: [{ url: '/honour-example/portrait.svg', caption: 'Elsie, about 1950' }, { url: '/honour-example/farm.svg', caption: 'The home place' }, { url: '/honour-example/wedding.svg', caption: 'Elsie and Nils, 1934' }] },
};
function examplePage(res, url) {
  if (url.searchParams.get('certificate')) return certificatePage(res, EX.m, EX.h, EX.town, '', `${SITE}/honour-example`);
  const cfg = honourCfg();
  const main = `<section class="wrap stack rm rm-person" style="padding-top:22px">
<p class="notice info"><b>This is an example.</b> Elsie and her family are made up, and the pictures are drawings. On a real page these are your own family's photos and words.</p>
<p class="eyebrow">In memory of</p><h1 class="rm-title">${esc(EX.m.name)}</h1><p class="rm-dates">1911 – 1994</p>
${honourSection(EX.m, EX.h, EX.town).replace(/href="[^"]*certificate=1"/, 'href="/honour-example?certificate=1"').replace('Print the certificate', 'See the certificate')}
<aside class="hn-offer"><h2>Make one for someone you love</h2><p>Find their town, open Cemetery &amp; Remembrance, and pick their name. Not listed yet? You can add them there.</p>
${cfg.link ? `<p><b>${esc(cfg.price)}, one time.</b> No subscription.</p>` : ''}<div class="btns"><a class="btn" href="/#towns">Find their town</a></div></aside></section>`;
  send(res, 200, page({ title: 'Example Honour Page | TownTales', desc: 'See what a TownTales Honour Page looks like: photos, a life story and a certificate for the family.', canonical: `${SITE}/honour-example`, main }), 'public, s-maxage=3600, stale-while-revalidate=86400');
}

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.searchParams.get('donatethanks')) return donateThanksPage(res);
  if (url.searchParams.get('thanks')) return thanksPage(res);
  if (url.searchParams.get('example')) return examplePage(res, url);
  const slug = String(url.searchParams.get('slug') || '').toLowerCase();
  const id = url.searchParams.get('id');
  try {
    const town = await loadTown(slug);
    if (!town) return notFound(res, "We don't have a town at that address.");
    if (id === 'add') return await addPage(req, res, town);
    if (id && url.searchParams.get('honour')) return await honourFormPage(req, res, town, id);
    if (id) return await memorialPage(req, res, town, id, url);
    return await indexPage(req, res, town, url);
  } catch (e) {
    console.error('remembrance failed', slug, id, e && e.message);
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end('<!doctype html><meta charset="utf-8"><title>Back shortly | TownTales</title><p style="font:20px/1.5 sans-serif;padding:24px">This page is having trouble loading. Please try again in a minute. <a href="/">TownTales home</a></p>');
  }
};

module.exports.surnameKey = surnameKey;
module.exports.TIER = TIER;
