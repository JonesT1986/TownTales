// Cemetery & Remembrance pages, fully server-rendered.
//   /<town>/remembrance             → the town's cemeteries and everyone remembered there (searchable)
//   /<town>/remembrance/<memorial>  → one person's permanent page (printed QR plaques point here: never change this URL)
//   /<town>/remembrance/<memorial>/honour        → Honour Page order form (photos + life story, paid once via Stripe)
//   /<town>/remembrance/<memorial>?certificate=1 → printable certificate for an honoured person
//   /honour/thanks                               → where Stripe sends people after paying
//   /donate/thanks                               → where Stripe sends people after a donation (kept here to stay under the function limit)
const { SITE, SB, KEY, PROV, PROV_SLUG, esc, q, page, send, notFound } = require('./_shell');

// Honour Pages switch on when at least one Stripe Payment Link is set in Vercel:
//   HONOUR_LINK_BASIC ($9.99, 1 photo) · HONOUR_LINK_STANDARD ($19.99, 3 photos) · HONOUR_LINK_FULL ($29, 6 photos + certificate)
//   HONOUR_LINK_BUNDLE ($49, Full + 60 s video) · HONOUR_LINK_VIDEO ($25, video add-on for an existing page)
// The old single HONOUR_PAYMENT_LINK keeps working: it is the Full option (price text from HONOUR_PRICE, default $29).
// Without any link, no offer is shown anywhere.
const LINK_RE = /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9_-]+$/;
const envLink = (k) => { const v = String(process.env[k] || '').trim(); return LINK_RE.test(v) ? v : ''; };
function honourCfg() {
  const legacy = envLink('HONOUR_PAYMENT_LINK');
  const T = {
    basic: { key: 'basic', label: 'Basic', price: '$9.99', cents: 999, photos: 1, certificate: false, link: envLink('HONOUR_LINK_BASIC'), blurb: '1 photo and their life story' },
    standard: { key: 'standard', label: 'Standard', price: '$19.99', cents: 1999, photos: 3, certificate: false, link: envLink('HONOUR_LINK_STANDARD'), blurb: 'Up to 3 photos and their life story' },
    full: { key: 'full', label: 'Full', price: '$29', cents: 2900, photos: 6, certificate: true, link: envLink('HONOUR_LINK_FULL') || legacy, blurb: 'Up to 6 photos, their life story and a printable certificate' },
    bundle: { key: 'bundle', label: 'Full + video', price: '$49', cents: 4900, photos: 6, certificate: true, link: envLink('HONOUR_LINK_BUNDLE'), blurb: 'Everything in Full, plus a video of up to 60 seconds' },
  };
  if (!envLink('HONOUR_LINK_FULL') && legacy) T.full.price = String(process.env.HONOUR_PRICE || '$29').trim().slice(0, 20);
  const tiers = Object.values(T).filter((t) => t.link);
  const multi = tiers.length > 1 || (tiers.length === 1 && tiers[0].key !== 'full');
  const from = tiers.length ? tiers.slice().sort((x, y) => x.cents - y.cents)[0].price : '';
  return {
    link: tiers.length ? tiers[0].link : '',
    price: multi ? from : (tiers[0] ? tiers[0].price : ''),
    tiers, multi, from, videoLink: envLink('HONOUR_LINK_VIDEO'),
  };
}
const hasCert = (h) => !h || !h.tier || h.tier === 'full' || h.tier === 'bundle';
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

async function loadTown(slug) {
  const rows = await q(`towns?slug=eq.${encodeURIComponent(slug)}&hidden=eq.false&select=slug,name,prov`);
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
<p>Know someone who rests in or near ${esc(town.name)} but isn't listed? Add them here. A volunteer checks every entry before it appears, and it's shown as <b>Community Memory</b> with you named as the source.</p>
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
<div class="field"><label for="mf-cem">Cemetery</label><select id="mf-cem" name="cem"><option value="">Not sure</option>${cems.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div>
<div class="field"><label for="mf-note">A few words about them <span class="hint">(optional, shown on their page)</span></label><textarea id="mf-note" name="note" maxlength="1500" placeholder="e.g. Farmed north of town for 40 years. Sang in the church choir."></textarea></div>
<div class="field"><label for="mf-src">How do you know this?</label><input type="text" id="mf-src" name="src" required placeholder="e.g. My grandmother; family Bible; the headstone; funeral card"><span class="hint">This is shown as the source.</span></div>
<div class="grid2">
<div class="field"><label for="mf-sname">Your name</label><input type="text" id="mf-sname" name="sname" required autocomplete="name"><span class="hint">Shown as the source.</span></div>
<div class="field"><label for="mf-rel">Your relationship to them</label><input type="text" id="mf-rel" name="rel" placeholder="e.g. Granddaughter"></div>
</div>
<div class="field"><label for="mf-email">Your email</label><input type="email" id="mf-email" name="email" required autocomplete="email"><span class="hint">Never shown. Only used if we have a question.</span></div>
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
  const [cems, summary, hon, found] = await Promise.all([
    q(`cemeteries?town=eq.${s}&select=*&order=name`),
    rpcGet('memorials_summary', { p_town: town.slug }),
    q(`honour_pages?town=eq.${s}&status=eq.published&select=memorial_id`, { all: true }).catch(() => []),
    filtered
      ? rpcGet('memorials_search', { p_town: town.slug, p_q: fq, p_cem: fc, p_limit: 200 })
      : rpcGet('memorials_sample', { p_town: town.slug, p_n: 20 }).then((rows) => ({ total: rows.length, rows })),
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
<div class="btns"><a class="btn" href="/${esc(town.slug)}/remembrance/add">Add a family member</a><a class="btn alt" href="/${esc(town.slug)}">Back to ${esc(town.name)}'s history</a></div>
</section>
${cems.length ? `<section class="wrap stack"><h2>${cems.length === 1 ? 'The cemetery' : 'The cemeteries'}</h2><div class="rm-cems">${cems.map((c) => cemeteryCard(c, count[c.id] || 0)).join('')}</div></section>` : ''}
${mems.length ? `<section class="wrap stack" id="names"><h2>Names</h2>
<form class="filters rm-filter" method="get" action="#names" role="search">
<div class="field"><label for="rm-q">Search by name</label><input type="search" id="rm-q" name="q" value="${esc(fq)}" placeholder="e.g. Anderson" autocomplete="off"></div>
${cems.length > 1 ? `<div class="field"><label for="rm-c">Cemetery</label><select id="rm-c" name="c"><option value="">All cemeteries</option>${cems.map((c) => `<option value="${esc(c.id)}"${c.id === fc ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>` : ''}
<div class="field rm-go"><button class="btn" type="submit">Search</button></div>
</form>
<p class="small muted" id="rm-count" role="status">${statusLine}</p>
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

const videoLinkOk = (h) => !!honourCfg().videoLink && !!h && h.tier !== 'bundle' && (!h.video_state || h.video_state === 'none');
function honourSection(m, h, town) {
  const photos = Array.isArray(h.photos) ? h.photos.filter((p) => p && /^https:\/\//.test(p.url)) : [];
  const when = monthYear(h.published_at);
  return `<section class="hn-page stack" aria-label="Honour Page">
${photos.length ? `<div class="hn-photos${photos.length === 1 ? ' one' : ''}">${photos.map((p, i) => `<figure${i === 0 ? ' class="lead"' : ''}><img src="${esc(p.url)}" alt="${esc(p.caption || 'Photo of ' + m.name)}" loading="${i ? 'lazy' : 'eager'}">${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ''}</figure>`).join('')}</div>` : ''}
${h.story ? `<div class="hn-story"><h2>${esc(firstName(m.name))}'s story</h2>${paras(h.story)}</div>` : ''}
<p class="hn-placed">${h.placed_by ? `Placed by ${esc(h.placed_by)}` : 'Placed by family'}${when ? ` · ${esc(when)}` : ''}</p>
${h.video_uid && /^[a-f0-9]{32}$/.test(h.video_uid) ? `<div class="hn-video"><iframe src="https://iframe.videodelivery.net/${esc(h.video_uid)}" title="Video of ${esc(m.name)}" allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;" allowfullscreen loading="lazy"></iframe></div>` : ''}
<div class="btns">${hasCert(h) ? `<a class="btn alt" href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}?certificate=1" rel="nofollow">Print the certificate</a>` : ''}${videoLinkOk(h) ? `<a class="btn alt" href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}/video" rel="nofollow">Add a video</a>` : ''}</div>
</section>`;
}

function honourOffer(m, town, cfg) {
  const fn = esc(firstName(m.name));
  const list = cfg.multi
    ? '<li>Family photos (1, 3 or 6, your choice)</li><li>Their life story, in your words</li><li>"Placed by" your family</li><li>A printable certificate with the Full option</li><li>Optional video of up to 60 seconds</li>'
    : '<li>Up to 6 family photos</li><li>Their life story, in your words</li><li>"Placed by" your family</li><li>A printable certificate</li>';
  return `<aside class="hn-offer" id="honour">
<p class="eyebrow">Honour Page</p>
<h2>Tell ${fn}'s story</h2>
<p>Add photos and a life story to this page, with a line saying your family placed it. It stays at this address for good${cfg.multi ? ', and the Full option includes a certificate to print and frame' : ', and you get a certificate to print and frame'}.</p>
<ul class="hn-list">${list}</ul>
<p><b>${cfg.multi ? 'From ' : ''}${esc(cfg.price)}, one time.</b> No subscription. It also helps keep TownTales free for every town.</p>
<div class="btns"><a class="btn" href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}/honour">Honour ${fn}</a></div>
</aside>`;
}

// One free photo per person (portrait or headstone), reviewed before it shows. Honour Pages add up to 6 more.
function freePhoto(m, town, ph, cfg) {
  const fn = esc(String(plainName(m)).split(/\s+/)[0] || 'them');
  if (ph) return `<figure class="rm-photo"><img src="${esc(ph.url)}" alt="${ph.kind === 'headstone' ? 'Headstone of ' : 'Photo of '}${esc(plainName(m))}" loading="lazy">
<figcaption>${ph.caption ? esc(ph.caption) + '<br>' : ''}<span class="small muted">Photo shared by ${esc(ph.shared_by)}${ph.relation ? ', ' + esc(ph.relation) : ''}</span>${cfg.link ? `<br><a class="small" href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}/honour">Add more photos and their story with an Honour Page</a>` : ''}</figcaption></figure>`;
  return `<details class="rm-addphoto"><summary><span class="btn sm alt">Add a photo of ${fn}</span> <span class="small muted">Free. A portrait or their headstone.</span></summary>
<form class="formbox stack" data-tt-memphoto data-mem="${esc(m.id)}" novalidate style="max-width:640px;margin-top:10px">
<div class="field"><label for="mp-file">Photo <span class="hint">(JPG, PNG or WebP)</span></label><input type="file" id="mp-file" name="file" accept="image/jpeg,image/png,image/webp" required><div id="mp-prev"></div></div>
<div class="grid2"><div class="field"><label for="mp-kind">What is it?</label><select id="mp-kind" name="kind"><option value="portrait">A photo of ${fn}</option><option value="headstone">Their headstone</option><option value="other">Something else</option></select></div>
<div class="field"><label for="mp-cap">Caption <span class="hint">(optional)</span></label><input type="text" id="mp-cap" name="caption" maxlength="200" placeholder="e.g. On the farm, about 1940"></div></div>
<div class="grid2"><div class="field"><label for="mp-name">Your name</label><input type="text" id="mp-name" name="name" required autocomplete="name"><span class="hint">Shown as "Photo shared by".</span></div>
<div class="field"><label for="mp-rel">How are you related? <span class="hint">(optional)</span></label><input type="text" id="mp-rel" name="rel" maxlength="80" placeholder="e.g. granddaughter"></div></div>
<div class="field"><label for="mp-email">Your email</label><input type="email" id="mp-email" name="email" required autocomplete="email"><span class="hint">Only so we can reach you about the photo. Never shown.</span></div>
<label class="hn-check"><input type="checkbox" name="ok" required> I have the right to share this photo.</label>
<p class="err" id="mp-err" role="alert"></p><button class="btn" type="submit">Send the photo</button>
<p class="small muted">We look at every photo before it goes up, usually within a few days. Each person can have one free photo.${cfg.link ? ` For more photos and their life story, <a href="/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}/honour">give ${fn} an Honour Page</a>.` : ''}</p>
</form><div id="mp-done" role="status"></div></details>`;
}

async function memorialPage(req, res, town, id, url) {
  let freePhotoRow = null;
  const [rows, hrows] = await Promise.all([
    q(`memorials?id=eq.${encodeURIComponent(id)}&town=eq.${encodeURIComponent(town.slug)}&status=eq.published&select=*`),
    q(`honour_pages?memorial_id=eq.${encodeURIComponent(id)}&status=eq.published&select=story,photos,placed_by,published_at,tier,video_state,video_uid&limit=1`)
      .catch(() => q(`honour_pages?memorial_id=eq.${encodeURIComponent(id)}&status=eq.published&select=story,photos,placed_by,published_at&limit=1`)).catch(() => []),
    q(`memorial_photos?memorial_id=eq.${encodeURIComponent(id)}&status=eq.published&select=url,caption,kind,shared_by,relation&limit=1`).catch(() => []),
  ]).then(([a, b, c]) => { freePhotoRow = c[0] || null; return [a, b]; });
  const m = rows[0];
  if (!m) return notFound(res, 'This remembrance record may be waiting for review, or the link may be mistyped.');
  const h = hrows[0] || null;
  const cems = m.cemetery_id ? await q(`cemeteries?id=eq.${encodeURIComponent(m.cemetery_id)}&select=*`) : [];
  const cem = cems[0] || null;
  const cn = cem ? cem.name : (m.cemetery_name || '');
  const prov = PROV[town.prov] || town.prov;
  const pageUrl = `${SITE}/${town.slug}/remembrance/${encodeURIComponent(m.id)}`;
  if (h && hasCert(h) && url.searchParams.get('certificate')) return certificatePage(res, m, h, town, cn, pageUrl);
  const cfg = honourCfg();
  const t = tierOf(m.tier);
  const facts = [];
  if (m.birth_date_label || m.birth_place) facts.push(`<dt>Born</dt><dd>${esc([m.birth_date_label, m.birth_place].filter(Boolean).join(', '))}</dd>`);
  if (m.death_date_label || m.death_place) facts.push(`<dt>Died</dt><dd>${esc([m.death_date_label, m.death_place].filter(Boolean).join(', '))}</dd>`);
  if (cn) facts.push(`<dt>Resting place</dt><dd>${cem ? `<a href="/${esc(town.slug)}/remembrance?c=${encodeURIComponent(cem.id)}#names" rel="nofollow">${esc(cn)}</a>` : esc(cn)}${cem && cem.location_desc ? `<br><span class="small muted">${esc(cem.location_desc)}</span>` : ''}</dd>`);
  const d = dates(m);

  const main = `<section class="wrap stack rm rm-person" style="padding-top:22px">
${crumbs(town, `<a href="/${esc(town.slug)}/remembrance">Cemetery &amp; Remembrance</a>`)}
<p class="eyebrow">In memory of</p>
<h1 class="rm-title">${fullName(m)}</h1>
${d ? `<p class="rm-dates">${esc(d)}</p>` : ''}
${h ? honourSection(m, h, town) : ''}
${!h ? freePhoto(m, town, freePhotoRow, cfg) : ''}
<div class="rm-card">
${facts.length ? `<dl class="kv rm-facts">${facts.join('')}</dl>` : '<p class="muted">No dates or places have been recorded yet.</p>'}
${m.note ? `<p class="rm-note">${esc(m.note)}</p>` : ''}
<div class="stack" style="gap:6px"><p>${pill(m.tier)}</p><p class="small">${esc(t.note)}</p></div>
${srcHtml(m.source, m.source_url)}
</div>
<p class="small muted">Dates and places are shown exactly as the source records them.</p>
${!h && cfg.link ? honourOffer(m, town, cfg) : ''}
<div class="btns"><a class="btn${!h && cfg.link ? ' alt' : ''}" href="/${esc(town.slug)}/remembrance/add">Add a family member</a>${process.env.FAMILY_TREES === '1' ? `<a class="btn alt" href="/${esc(town.slug)}/tree/new?person=${encodeURIComponent(m.id)}" rel="nofollow">Add to a family tree</a>` : ''}<a class="btn alt" href="/${esc(town.slug)}/remembrance">Everyone remembered in ${esc(town.name)}</a></div>
<div class="rm-fix small"><p>Something wrong or missing? <a href="/#corrections">Tell us</a> and paste in this page's address:</p>
<div class="rm-copyrow"><code class="rm-url">${esc(pageUrl)}</code><button type="button" class="btn sm alt" data-copy-url="${esc(pageUrl)}">Copy address</button></div>
<p class="rm-copied" role="status" aria-live="polite"></p></div>
</section>`;

  const desc = h && h.story
    ? `${plainName(m)}${d ? ' (' + d + ')' : ''}, ${town.name}, ${prov}. ${String(h.story).replace(/\s+/g, ' ').slice(0, 140)}…`
    : `${plainName(m)}${d ? ' (' + d + ')' : ''}${cn ? ', resting at ' + cn : ''}, ${town.name}, ${prov}. ${t.label} record with source.`;
  const person = { '@type': 'Person', name: m.name };
  if (m.maiden_name) person.additionalName = m.maiden_name;
  if (m.birth_place) person.birthPlace = { '@type': 'Place', name: m.birth_place };
  if (m.death_place) person.deathPlace = { '@type': 'Place', name: m.death_place };
  if (h && h.photos && h.photos[0]) person.image = h.photos[0].url;
  else if (freePhotoRow) person.image = freePhotoRow.url;
  const html = page({
    title: `${plainName(m)}${d ? ' (' + d + ')' : ''} — ${cn ? cn + ', ' : ''}${town.name}, ${prov} | TownTales`,
    desc, canonical: pageUrl, main, noindex: String(m.id).length > 150, // bad imported ids: keep out of Google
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
  const photo = Array.isArray(h.photos) && h.photos[0] && /^https:\/\//.test(h.photos[0].url) ? h.photos[0].url : '';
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
<form class="formbox hn-form" data-tt-honourform data-mem="${esc(tg.id)}" data-link="${esc(cfg.link)}"${cfg.multi ? ' data-multi="1"' : ''} novalidate>
${cfg.multi ? `<fieldset class="field hn-tiers"><legend>Choose an option</legend>
${cfg.tiers.map((t, i) => `<label class="hn-tier"><input type="radio" name="tier" value="${t.key}" data-link="${esc(t.link)}" data-max="${t.photos}" data-price="${esc(t.price)}"${(t.key === 'full' || (!cfg.tiers.some((x) => x.key === 'full') && i === 0)) ? ' checked' : ''}> <span><b>${esc(t.label)} · ${esc(t.price)}</b><br><span class="small">${esc(t.blurb)}</span></span></label>`).join('\n')}
</fieldset>` : ''}
<div class="field"><label for="hn-story">${fn}'s story</label><textarea id="hn-story" name="story" maxlength="6000" rows="9" placeholder="Where they grew up, who they married, the work they did, what people remember about them."></textarea><span class="hint">Plain words are perfect. Leave a blank line between paragraphs.</span></div>
<div class="field"><label for="hn-files">Photos <span class="hint" id="hn-max">(up to 6)</span></label><input type="file" id="hn-files" name="files" accept="image/*" multiple><span class="hint">The first photo is shown largest and goes on the certificate.</span><div class="hn-prev" id="hn-prev"></div></div>
${cfg.multi && cfg.tiers.some((t) => t.key === 'bundle') ? `<div class="field" id="hn-vidfield" hidden><label for="hn-vid">Link to your video <span class="hint">(up to 60 seconds)</span></label><input type="url" id="hn-vid" name="video" maxlength="500" placeholder="https://… (Google Drive, Dropbox, iCloud or YouTube link)"><span class="hint">Make sure the link lets anyone with it view the video. We upload it to your page after we've looked it over.</span></div>` : ''}
<div class="field"><label for="hn-by">Placed by</label><input type="text" id="hn-by" name="by" maxlength="200" placeholder="e.g. The Anderson family"><span class="hint">Shown on the page as "Placed by …".</span></div>
<div class="grid2">
<div class="field"><label for="hn-name">Your name</label><input type="text" id="hn-name" name="name" required autocomplete="name"></div>
<div class="field"><label for="hn-rel">Your relationship to ${fn}</label><input type="text" id="hn-rel" name="rel" placeholder="e.g. Grandson"></div>
</div>
<div class="field"><label for="hn-email">Your email</label><input type="email" id="hn-email" name="email" required autocomplete="email"><span class="hint">Never shown. For your receipt, and we'll email you when the page is live.</span></div>
<label class="hn-check"><input type="checkbox" name="ok" required> I'm family (or have the family's blessing), and I have the right to share these photos and words.</label>
<p class="small">Next you'll pay <b id="hn-price">${esc(cfg.multi ? (cfg.tiers.find((t) => t.key === "full") || cfg.tiers[0]).price : cfg.price)}</b> securely with Stripe. A volunteer looks over every Honour Page before it goes live, usually within 2 days. If we can't publish it, you get a full refund.</p>
<p class="err" id="hn-err" role="alert"></p>
<button class="btn" type="submit">Continue to payment</button>
</form>`;
  }
  const main = `<section class="wrap stack rm rm-person" style="padding-top:22px">
${crumbs(town, `<a href="/${esc(town.slug)}/remembrance">Cemetery &amp; Remembrance</a>`)}
<p class="eyebrow">Honour Page</p>
<h1>Honour ${esc(tg.name)}</h1>
${d ? `<p class="rm-dates">${esc(d)}</p>` : ''}
<p class="lede">Add photos and their life story to ${fn}'s permanent page on TownTales${cfg.multi ? '. The Full option includes a certificate to print for the family.' : ', with a certificate to print for the family.'}</p>
${body}
<p><a href="${back}">← Back</a></p>
</section>`;
  const html = page({ title: `Honour ${tg.name} | TownTales`, desc: `Add photos and a life story to ${tg.name}'s permanent remembrance page.`, main, noindex: true });
  send(res, 200, html, NOSTORE);
}

// Video add-on for a published Honour Page: /<town>/remembrance/<id>/video (bought separately, any tier).
async function videoFormPage(req, res, town, id) {
  const cfg = honourCfg();
  const rows = await q(`memorials?id=eq.${encodeURIComponent(id)}&town=eq.${encodeURIComponent(town.slug)}&status=eq.published&select=id,name,maiden_name,birth_date_label,death_date_label`);
  const m = rows[0];
  if (!m) return notFound(res, 'We couldn\'t find that person. The link may be mistyped.');
  const hp = await q(`honour_pages?memorial_id=eq.${encodeURIComponent(id)}&status=eq.published&select=id,tier,video_state&limit=1`).catch(() => []);
  const h = hp[0];
  const fn = esc(firstName(m.name));
  const back = `/${esc(town.slug)}/remembrance/${encodeURIComponent(m.id)}`;
  let body;
  if (!h) body = `<p>${esc(m.name)} needs an Honour Page first. <a href="${back}/honour">Start one here</a>.</p>`;
  else if (h.tier === 'bundle' || (h.video_state && h.video_state !== 'none')) body = `<div class="rm-ok"><p>${esc(m.name)}'s page already has a video on its way or in place.</p><p><a href="${back}">Back to their page</a></p></div>`;
  else if (!cfg.videoLink) body = `<div class="pv-soon"><p>Video isn't open just yet. Please check back soon.</p></div>`;
  else body = `<form class="formbox hn-form" data-tt-videoform data-mem="${esc(m.id)}" data-link="${esc(cfg.videoLink)}" novalidate>
<div class="field"><label for="hv-link">Link to your video <span class="hint">(up to 60 seconds)</span></label><input type="url" id="hv-link" name="video" maxlength="500" required placeholder="https://… (Google Drive, Dropbox, iCloud or YouTube link)"><span class="hint">Make sure the link lets anyone with it view the video. We upload it to ${fn}'s page after we've looked it over.</span></div>
<div class="grid2"><div class="field"><label for="hv-name">Your name</label><input type="text" id="hv-name" name="name" required autocomplete="name"></div>
<div class="field"><label for="hv-email">Your email</label><input type="email" id="hv-email" name="email" required autocomplete="email"><span class="hint">Never shown. For your receipt.</span></div></div>
<p class="small">Next you'll pay <b>$25</b> securely with Stripe. A volunteer looks over every video before it goes live. If we can't publish it, you get a full refund.</p>
<p class="err" id="hv-err" role="alert"></p>
<button class="btn" type="submit">Continue to payment</button>
</form>`;
  const main = `<section class="wrap stack rm rm-person" style="padding-top:22px">
${crumbs(town, `<a href="/${esc(town.slug)}/remembrance">Cemetery &amp; Remembrance</a>`)}
<p class="eyebrow">Honour Page video</p>
<h1>Add a video for ${esc(m.name)}</h1>
<p class="lede">A video of up to 60 seconds, shown on ${fn}'s permanent page.</p>
${body}
<p><a href="${back}">← Back</a></p>
</section>`;
  send(res, 200, page({ title: `Add a video for ${m.name} | TownTales`, desc: `Add a short video to ${m.name}'s Honour Page.`, main, noindex: true }), NOSTORE);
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

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.searchParams.get('donatethanks')) return donateThanksPage(res);
  if (url.searchParams.get('thanks')) return thanksPage(res);
  const slug = String(url.searchParams.get('slug') || '').toLowerCase();
  const id = url.searchParams.get('id');
  try {
    const town = await loadTown(slug);
    if (!town) return notFound(res, "We don't have a town at that address.");
    if (id === 'add') return await addPage(req, res, town);
    if (id && url.searchParams.get('honour')) return await honourFormPage(req, res, town, id);
    if (id && url.searchParams.get('video')) return await videoFormPage(req, res, town, id);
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
