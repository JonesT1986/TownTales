// SEO layer for TownTales.
// Wraps api/page.js (which itself wraps api/town.js) and, for crawlers and
// first paint, adds what the JavaScript app otherwise builds only in the browser:
//   1. the town's timeline and archive, server-rendered into <main id="view">
//      (the app replaces this same container when its script runs, so visitors
//      see identical content);
//   2. real <a href> links search engines can follow (the app's own links are #fragments): every town on the
//      homepage, the province lists on town pages;
//   3. a canonical tag on the homepage and JSON-LD structured data.
// Any failure falls back to serving page.js exactly as before.

const page = require('./page');
const MS = require('./_milestones');
const { getApp } = require('./_app');
const ON = require('./_oldnames');

const SITE = 'https://www.towntales.ca';
const ARCHIVE_MIN = 25; // the town page shows this many archive items in full
const PROV = { SK: 'Saskatchewan', AB: 'Alberta', MB: 'Manitoba', BC: 'British Columbia', ON: 'Ontario', QC: 'Quebec', NB: 'New Brunswick', NS: 'Nova Scotia', PE: 'Prince Edward Island', NL: 'Newfoundland and Labrador', YT: 'Yukon', NT: 'Northwest Territories', NU: 'Nunavut' };
const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const provSlug = (c) => String(PROV[c] || c).toLowerCase().replace(/ /g, '-');
const jsonLd = (o) => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';

let creds = null;
function supa() {
  if (creds) return creds;
  const html = getApp() || '';
  const url = (html.match(/https:\/\/[a-z0-9]+\.supabase\.co/) || [])[0];
  const key = (html.match(/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/) || [])[0];
  creds = url && key ? { url, key } : false;
  return creds;
}
// all=true pages through results: the API returns at most 1000 rows per call.
async function q(path, all) {
  const c = supa();
  if (!c) throw new Error('no db config');
  const out = [];
  for (let from = 0, step = 1000; ; from += step) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 4000);
    let rows;
    try {
      const h = { apikey: c.key, Authorization: 'Bearer ' + c.key };
      if (all) { h['Range-Unit'] = 'items'; h.Range = from + '-' + (from + step - 1); }
      const r = await fetch(c.url + '/rest/v1/' + path, { headers: h, signal: ctl.signal });
      if (!r.ok) throw new Error('db ' + r.status);
      rows = await r.json();
    } finally { clearTimeout(t); }
    out.push(...rows);
    if (!all || rows.length < step) return out;
  }
}

// The full town list is the same for every page, so keep it for 5 minutes. If the database is failing,
// keep using the old copy, and wait 15 seconds before asking again.
let townList = { at: 0, rows: null };
let townFailedAt = 0;
async function allTowns() {
  if (townList.rows && Date.now() - townList.at < 5 * 60 * 1000) return townList.rows;
  if (Date.now() - townFailedAt >= 15 * 1000) {
    try {
      townList = { at: Date.now(), rows: await q('towns?select=slug,name,prov,est&hidden=eq.false&order=name.asc,slug.asc', true) };
      return townList.rows;
    } catch (e) { townFailedAt = Date.now(); }
  }
  if (townList.rows) return townList.rows;
  throw new Error('towns unavailable');
}

// Run page.js against a capturing response so we can edit its HTML.
function capture(req) {
  return new Promise((resolve, reject) => {
    const headers = {};
    let body = '';
    const res = {
      statusCode: 200,
      setHeader(k, v) { headers[k.toLowerCase()] = v; return res; },
      getHeader(k) { return headers[k.toLowerCase()]; },
      removeHeader(k) { delete headers[k.toLowerCase()]; },
      status(c) { res.statusCode = c; return res; },
      write(c) { body += c == null ? '' : String(c); return true; },
      end(c) { if (c != null) body += String(c); resolve({ statusCode: res.statusCode, headers, body }); return res; },
      send(c) { return res.end(c); },
    };
    Promise.resolve(page(req, res)).catch(reject);
  });
}

function directory(towns, current) {
  const byProv = {};
  for (const t of towns) (byProv[t.prov] = byProv[t.prov] || []).push(t);
  const groups = Object.keys(byProv).sort().map((p) =>
    '<div><h3><a href="/province/' + esc(String(PROV[p] || p).toLowerCase().replace(/ /g, '-')) + '">' + esc(PROV[p] || p) + ' towns</a></h3><p class="small" style="line-height:1.9">' +
    byProv[p].map((t) => t.slug === current
      ? '<b>' + esc(t.name) + '</b>'
      : '<a href="/' + esc(t.slug) + '">' + esc(t.name) + '</a>').join(' · ') +
    '</p></div>').join('');
  // Collapsed by default so the footer stays short (it used to list every town). The links are still real <a href>
  // elements in the page HTML, so search engines read them exactly as before; a visitor opens the list with one tap.
  return '<div class="wrap" style="display:block;padding-block:0 18px"><details id="ssr-dir" style="border-top:1px solid rgba(237,227,210,.25)">' +
    '<summary style="cursor:pointer;padding:14px 0;font-weight:700;color:#fff;min-height:44px">Browse all ' + towns.length + ' towns A–Z</summary>' +
    '<nav aria-label="All towns" id="ssr-towns" style="padding:8px 0 4px;display:grid;gap:16px">' + groups + '</nav></details></div>';
}

// Town and archive pages link to the province lists, not to every town. Printing all 3,000+ town links on all
// 3,000+ town pages made most of each page the same as every other one. The full A-Z list stays on the homepage,
// and /province/<name> lists every town in that province.
function provinceLinks(towns) {
  const n = {};
  for (const t of towns) n[t.prov] = (n[t.prov] || 0) + 1;
  const links = Object.keys(n).filter((p) => PROV[p]).sort((a, b) => PROV[a].localeCompare(PROV[b]))
    .map((p) => '<a href="/province/' + provSlug(p) + '">' + esc(PROV[p]) + ' (' + n[p] + ')</a>').join(' · ');
  return '<div class="wrap" style="display:block;padding-block:0 18px"><nav aria-label="Towns by province" id="ssr-provs" style="border-top:1px solid rgba(237,227,210,.25);padding-top:14px">' +
    '<h3>Browse towns by province</h3><p class="small" style="line-height:1.9">' + links + '</p></nav></div>';
}

// A description drawn from the town's own timeline ("Drayton Valley, Alberta history from 1810 to 2025: ...")
// instead of the same sentence with the name swapped. Returns '' when there isn't enough to say.
function townDesc(town, timeline, items) {
  const prov = PROV[town.prov] || town.prov;
  const clean = (v) => String(v || '').replace(/\s+/g, ' ').trim().replace(/[.;,:]+$/, '');
  const years = timeline.map((e) => Number(e.year)).filter((y) => y > 1000 && y < 2200);
  const titles = [...new Set(timeline.map((e) => clean(e.title)).filter((x) => x && x.length <= 60))];
  if (years.length < 3 || titles.length < 2) return '';
  const lo = Math.min(...years), hi = Math.max(...years);
  let d = town.name + ', ' + prov + ' history' + (hi > lo ? ' from ' + lo + ' to ' + hi : '') + ': ';
  // spread the picks across the timeline: first, middle, last, then whatever still fits
  const order = [...new Set([0, Math.floor(titles.length / 2), titles.length - 1, ...titles.keys()])];
  const picked = [];
  for (const i of order) if (picked.length < 3 && (d + picked.concat([i]).map((k) => titles[k]).join('; ')).length <= 140) picked.push(i);
  if (!picked.length) return '';
  d += picked.sort((a, b) => a - b).map((k) => titles[k]).join('; ') + '.';
  const tail = ' ' + timeline.length + ' sourced entries.';
  return d.length + tail.length <= 158 && timeline.every((e) => e.tier !== 'memory') ? d + tail : d;
}

function setDesc(html, desc) {
  const v = esc(desc);
  return html.replace(/(<meta\s+name="description" content=")[^"]*/i, (m, a) => a + v)
    .replace(/(<meta\s+property="og:description" content=")[^"]*/i, (m, a) => a + v);
}

function townBody(town, timeline, items, archive, cems, clips, teams, towns) {
  cems = cems || []; clips = clips || []; teams = teams || []; towns = towns || [];
  const prov = PROV[town.prov] || town.prov;
  const provHref = '/province/' + provSlug(town.prov);
  let h = '<section class="wrap stack" id="ssr-town"><p class="small"><a href="/">TownTales</a> › <a href="' + provHref + '">' + esc(prov) + '</a> › ' + esc(town.name) + '</p>' +
    '<h1>' + esc(town.name) + ', ' + esc(prov) + (archive ? ' — Archive' : '') + '</h1>';
  if (ON.oldNames(town.slug).length) h += '<p><b>This page includes ' + esc(ON.list(ON.oldNames(town.slug))) + '.</b></p>';
  if (!archive) {
    h += '<p>A community-built history of ' + esc(town.name) + ', ' + esc(prov) + ': ' + timeline.length + ' timeline entries and ' + items.length + ' archive items so far. <a href="/' + esc(town.slug) + '/archive">Browse the full archive</a>.</p>';
    if (timeline.length) {
      h += '<h2>' + esc(town.name) + ' history timeline</h2><ol>';
      for (const e of timeline) h += '<li><h3>' + esc(e.label || e.year || '') + (e.title ? ' — ' + esc(e.title) : '') + '</h3><p>' + esc(e.body) + '</p><p class="small">' + (e.tier === 'memory' ? 'Community memory' : 'Documented') + (e.cite ? ' · Source: ' + esc(e.cite) : '') + '</p></li>';
      h += '</ol>';
    } else {
      h += '<p>' + esc(town.name) + '\'s page is just getting started. Have an old photo or a story? You could be the first to add it.</p>';
    }
  } else {
    h += '<p>Photos, stories, clippings and documents about ' + esc(town.name) + ' shared by locals. <a href="/' + esc(town.slug) + '">See the ' + esc(town.name) + ' timeline</a>.</p>';
  }
  if (!archive) {
    h += '<h2>' + esc(town.name) + ' Cemetery &amp; Remembrance</h2><p>' +
      (cems.length ? 'Cemeteries: ' + cems.map((c) => esc(c.name)).join(', ') + '. ' : '') +
      '<a href="/' + esc(town.slug) + '/remembrance">Search the people remembered in ' + esc(town.name) + '</a>, or add someone from your family.</p>';
  }
  if (!archive && teams.length) {
    const tierLabel = (t) => (t === 'community' ? 'Community Memory' : 'Verified');
    const champ = (c) => (c == null ? '' : typeof c === 'object' ? [c.year || c.years || c.date, c.title || c.name || c.text].filter(Boolean).join(' — ') : String(c));
    const bySport = {};
    for (const t of teams) (bySport[t.sport] = bySport[t.sport] || []).push(t);
    h += '<h2>' + esc(town.name) + ' Sports &amp; Teams</h2>';
    for (const sp of Object.keys(bySport)) {
      h += '<h3>' + esc(sp) + '</h3><ul>';
      for (const t of bySport[sp]) {
        const ch = (Array.isArray(t.championships) ? t.championships : []).map(champ).filter(Boolean);
        h += '<li><h4>' + esc(t.name) + '</h4><p>' + [t.league && 'League: ' + esc(t.league), t.years_label && 'Years: ' + esc(t.years_label), t.home_venue && 'Home: ' + esc(t.home_venue)].filter(Boolean).join(' · ') + '</p>' +
          (ch.length ? '<p>Championships:</p><ul>' + ch.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul>' : '') +
          (t.note ? '<p>' + esc(t.note) + '</p>' : '') +
          '<p class="small">' + tierLabel(t.tier) + ' · Source: ' + esc(t.source) + '</p></li>';
      }
      h += '</ul>';
    }
  }
  if (archive && clips.length) {
    h += '<h2>Newspaper clippings from ' + esc(town.name) + '</h2><ul>';
    for (const c of clips) {
      const t = [c.paper_name, c.date_label].filter(Boolean).join(', ') || 'Newspaper clipping';
      h += '<li><h3>' + esc(t) + '</h3>' + (c.description ? '<p>' + esc(c.description) + '</p>' : '') +
        (c.transcription ? '<p>' + (c.transcription_status === 'transcribed' ? '<b>AI transcription — not yet verified.</b> ' : '') + esc(String(c.transcription).slice(0, 1500)) + '</p>' : '') +
        '<p class="small">Source: ' + esc(t) + (c.submitter_name ? ' · Shared by ' + esc(c.submitter_name) : '') + '</p></li>';
    }
    h += '</ul>';
  }
  if (items.length) {
    h += '<h2>From the ' + esc(town.name) + ' archive</h2><ul>';
    for (const it of items.slice(0, archive ? 200 : 25)) {
      const body = String(it.body || '');
      h += '<li><h3>' + esc(it.title || 'Untitled') + '</h3>' +
        (body ? '<p>' + esc(body) + '</p>' : '') +
        (it.source ? '<p class="small">Source: ' + esc(it.source) + '</p>' : '') + '</li>';
    }
    h += '</ul>';
  }
  if (!archive) {
    const same = towns.filter((t) => t.prov === town.prov);
    const i = same.findIndex((t) => t.slug === town.slug);
    if (i >= 0 && same.length > 1) {
      const pick = [];
      for (let k = 1; pick.length < 8 && k < same.length; k++) {
        const a = same[(i + k) % same.length];
        if (a.slug !== town.slug && !pick.includes(a)) pick.push(a);
        const b = same[(i - k + same.length) % same.length];
        if (pick.length < 8 && b.slug !== town.slug && !pick.includes(b)) pick.push(b);
      }
      h += '<h2>More towns in ' + esc(prov) + '</h2><p>' + pick.map((t) => '<a href="/' + esc(t.slug) + '">' + esc(t.name) + '</a>').join(' · ') +
        ' · <a href="' + provHref + '">All ' + esc(prov) + ' towns</a></p>';
    }
  }
  return h + '</section>';
}

module.exports = async (req, res) => {
  let out;
  try {
    out = await capture(req);
  } catch (e) {
    return page(req, res); // never make things worse
  }
  let html = out.body;
  let dataFailed = false;
  try {
    const isHtml = String(out.headers['content-type'] || '').includes('text/html');
    if (out.statusCode === 200 && isHtml && html.includes('<main id="view"></main>')) {
      const url = new URL(req.url, 'http://localhost');
      const slug = String(url.searchParams.get('slug') || '').toLowerCase();
      const archive = url.searchParams.get('sub') === 'archive';
      const towns = await allTowns();
      const msYear = MS.yearNow();
      const inject = [];
      let main = '';

      if (slug === '_home') {
        if (!/rel=["']canonical["']/i.test(html)) inject.push('<link rel="canonical" href="' + SITE + '/">');
        inject.push(jsonLd({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'TownTales', url: SITE + '/', description: 'Community-built history of small towns across Canada: old photos, stories, clippings and timelines.' }));
        main = '<section class="wrap stack" id="ssr-home"><h1>Small-Town History: Photos, Stories and Books</h1>' +
          '<p>Old photos, stories, clippings and a timeline for ' + towns.length + ' small towns, built from what locals share.</p>' +
          '<p>New towns are added every week — and every town\'s history grows with your help. <a href="/#upload">Add a memory, a photo, or your family\'s story →</a></p>' +
          '<h2>This site grows one town, and one memory, at a time.</h2>' +
          '<p>New towns are added every week, but the real history doesn\'t live in archives — it lives with the people who were there. If you know a story, hold a photo, or have your community\'s history book on a shelf, you can put it where it belongs: on your town\'s page, with your name on it as the source.</p>' +
          '<ul><li>Share a memory or correct a date on any town\'s timeline</li><li><a href="/share-a-book">Share your community\'s history book</a> — no scanner needed: clear phone photos of the pages work great</li><li>Add your family\'s people to the town\'s Cemetery &amp; Remembrance section</li></ul>' +
          '<p>Every entry is sourced and credited. This history belongs to the towns — we\'re just keeping it safe.</p>' +
          '<p><a href="/province">Browse towns by province</a></p></section>';
        const ms = MS.celebrating(towns, msYear);
        if (ms.length) main += '<p><a href="/milestones">🎉 ' + ms.length + (ms.length === 1 ? ' town celebrates' : ' towns celebrate') + ' a milestone birthday in ' + msYear + ' →</a></p>';
        try { main += await require('./_book').booksSection(); } catch (e) { /* the books shelf is optional */ }
      } else {
        const town = towns.find((t) => t.slug === slug);
        if (town) {
          const s = encodeURIComponent(slug);
          const soft = (p) => p.catch(() => []); // new tables: never let them break the town page
          const [timeline, items, cems, clips, teams, rmRow] = await Promise.all([
            archive ? Promise.resolve([]) : q('timeline?town=eq.' + s + '&select=year,label,title,body,tier,cite&order=year,sort'),
            q('items?town=eq.' + s + '&status=eq.published&select=title,body,year,source&order=created_at.desc'),
            archive ? Promise.resolve([]) : soft(q('cemeteries?town=eq.' + s + '&select=name&order=name')),
            archive ? soft(q('clippings?town=eq.' + s + '&select=paper_name,date_label,description,transcription,transcription_status,submitter_name&order=created_at.desc&limit=100')) : Promise.resolve([]),
            archive ? Promise.resolve([]) : soft(q('teams?town=eq.' + s + '&select=name,sport,league,years_label,home_venue,championships,note,tier,source&order=sport,name')),
            soft(q('towns?slug=eq.' + s + '&select=intro,rm:rms!towns_rm_fkey(slug,name,number,prov,kind_label,full_name)')),
          ]);
          main = townBody(town, timeline, items, archive, cems, clips, teams, towns);
          // The town's own introduction, the same text visitors see under the name. It is what makes each page different.
          const intro = String((rmRow && rmRow[0] && rmRow[0].intro) || '').trim();
          if (intro && !archive) main = main.replace('</h1>', () => '</h1><p>' + esc(intro) + '</p>');
          const rm = rmRow && rmRow[0] && rmRow[0].rm;
          if (rm && rm.slug) main = main.replace('</h1>', '</h1><p class="small">Part of the <a href="/rm/' + esc(rm.slug) + '">' + esc(require('./_rm').rmTitle(rm)) + '</a></p>');
          // The town page now carries every archive item in full (up to 25), so an archive page with 25 or fewer
          // items and no clippings repeats it. Keep it for visitors, but out of Google (matches sitemap.js).
          if (archive && items.length <= ARCHIVE_MIN && !clips.length) inject.push('<meta name="robots" content="noindex, follow">');
          if (!archive) { const d = townDesc(town, timeline, items); if (d) html = setDesc(html, d); }
          const msBanner = MS.banner(town, msYear);
          if (msBanner) main = '<style>' + MS.CSS + '</style>' + main.replace('<h1>', msBanner + '<h1>');
          const prov = PROV[town.prov] || town.prov;
          const pageUrl = SITE + '/' + slug + (archive ? '/archive' : '');
          inject.push(jsonLd({
            '@context': 'https://schema.org', '@type': 'WebPage', url: pageUrl,
            name: town.name + ', ' + prov + (archive ? ' — Archive' : ' — History and Timeline'),
            about: { '@type': 'Place', name: town.name + ', ' + prov, address: { '@type': 'PostalAddress', addressLocality: town.name, addressRegion: town.prov, addressCountry: 'CA' } },
            breadcrumb: { '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'TownTales', item: SITE + '/' },
              { '@type': 'ListItem', position: 2, name: prov, item: SITE + '/province/' + provSlug(town.prov) },
              { '@type': 'ListItem', position: 3, name: town.name, item: SITE + '/' + slug },
            ].concat(archive ? [{ '@type': 'ListItem', position: 4, name: 'Archive', item: pageUrl }] : []) },
          }));
        }
      }

      // Ask for the app's town list as soon as the page starts arriving.
      inject.push('<script>if(location.hash.indexOf("#admin")!==0){window.ttBoot=fetch("/api/extra?kind=boot");window.ttBoot.catch(function(){})}</script>');
      if (main) {
        // Visitors with JavaScript see "Loading" instead of the plain text while the app starts. The text stays in the
        // page for search engines, shows without JavaScript, and is revealed after 8 seconds if the app never draws.
        inject.push('<style>.tt-load{display:none}.tt-wait .tt-load{display:block;text-align:center;padding:30vh 16px;font:700 1.2rem/1.4 var(--hand);color:var(--red)}.tt-wait .tt-text{display:none}.tt-wait #view{min-height:100vh}</style>' +
          '<script>(function(c){c.add("tt-wait");setTimeout(function(){c.remove("tt-wait")},8000)})(document.documentElement.classList)</script>');
        html = html.replace('<main id="view"></main>', () => '<main id="view"><p class="tt-load" role="status">Loading TownTales…</p><div class="tt-text">' + main + '</div></main>');
      }
      if (towns.length) html = html.replace('</footer>', () => (slug === '_home' ? directory(towns, slug) : provinceLinks(towns)) + '</footer>');
      if (inject.length) html = html.replace('</head>', inject.join('') + '</head>');
    }
  } catch (e) {
    html = out.body; // data fetch failed: serve the original page unchanged
    dataFailed = true;
  }
  res.statusCode = out.statusCode;
  for (const [k, v] of Object.entries(out.headers)) {
    if (k !== 'content-length') res.setHeader(k, v);
  }
  // Don't let the network keep the plain fallback page for an hour.
  if (dataFailed) res.setHeader('Cache-Control', 'public, s-maxage=60');
  res.end(html);
};
module.exports.townDesc = townDesc;
