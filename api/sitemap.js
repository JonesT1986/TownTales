// Sitemap index + child sitemaps.
//   /sitemap.xml                    -> index (this is the only one to submit in Search Console)
//   /sitemap-core.xml               -> home, provinces, towns, archives, sports, each town's /remembrance page
//   /sitemap-remembrance-<n>.xml    -> remembrance people WITH CONTENT only, CHUNK rows per file (n starts at 1)
// Dec 6 2026: only memorials with has_content (approved photo, Honour Page or a real biography) are listed,
// with <lastmod> = content_updated_at. The ~100k name-only pages are noindex and are not listed: Search
// Console showed ~84k of them stuck at "Discovered - currently not indexed" after they went in Nov 23-27.
// Google rejects a sitemap over 50,000 URLs or with any URL over 2,048 characters, so people are split
// into chunks and absurdly long ids (bad imported data) are left out.
const { getTowns } = require('./_towns');
const { q, PROV_SLUG, SB, KEY } = require('./_shell');

const S = 'https://www.towntales.ca';
const CHUNK = 10000;          // rows per remembrance file (well under the 50,000 limit)
const PAGE = 1000;            // rows per database request (the API's cap)
const MAX_ID = 150;           // longer ids are bad data; the page itself is noindexed too
const esc = (u) => u.replace(/&/g, '&amp;');

function send(res, xml) {
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.end('<?xml version="1.0" encoding="UTF-8"?>\n' + xml + '\n');
}
// A url is a string, or { loc, lastmod } (lastmod: ISO timestamp; written as a date).
const urlset = (urls) => '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map((u) => {
    const loc = typeof u === 'string' ? u : u.loc;
    const lm = typeof u === 'string' ? '' : String(u.lastmod || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(lm)
      ? `  <url><loc>${esc(loc)}</loc><lastmod>${lm}</lastmod></url>`
      : `  <url><loc>${esc(loc)}</loc><changefreq>weekly</changefreq></url>`;
  }).join('\n') + '\n</urlset>';

const headers = (extra) => Object.assign({ apikey: KEY, Authorization: 'Bearer ' + KEY, 'Range-Unit': 'items' }, extra);
const WITH_CONTENT = 'status=eq.published&has_content=eq.true';

async function countMemorials() {
  const r = await fetch(`${SB}/rest/v1/memorials?${WITH_CONTENT}&select=id`, { headers: headers({ Prefer: 'count=exact', Range: '0-0' }) });
  const m = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
  if (!m) throw new Error('no count');
  return Number(m[1]);
}

// Rows [from, to) of the memorials with content, read PAGE at a time (the API's 1,000-row cap).
async function memorialRows(from, to) {
  const jobs = [];
  for (let s = from; s < to; s += PAGE) {
    const e = Math.min(s + PAGE, to) - 1;
    jobs.push(fetch(`${SB}/rest/v1/memorials?${WITH_CONTENT}&select=id,town,content_updated_at&order=id`, { headers: headers({ Range: `${s}-${e}` }) })
      .then((r) => (r.ok ? r.json() : r.status === 416 ? [] : Promise.reject(new Error('memorials ' + r.status)))));  // 416 = page is past the last row
  }
  return [].concat(...(await Promise.all(jobs)));
}

// Towns with at least one published name: their /remembrance page is indexable and goes in sitemap-core.
async function memorialTowns() {
  const r = await fetch(`${SB}/rest/v1/rpc/memorial_towns`, { headers: headers({}) });
  if (!r.ok) throw new Error('memorial_towns ' + r.status);
  const list = await r.json();
  return Array.isArray(list) ? list : [];
}

// Towns with more than ARCHIVE_MIN published items, or any clippings. Their archive page is worth indexing;
// the rest repeat the town page and are noindexed there.
const ARCHIVE_MIN = 25;
async function archiveTowns() {
  const r = await fetch(`${SB}/rest/v1/items?status=eq.published&select=id`, { headers: headers({ Prefer: 'count=exact', Range: '0-0' }) });
  const m = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
  if (!m) throw new Error('no item count');
  const total = Number(m[1]);
  const rows = [];
  const one = (s) => fetch(`${SB}/rest/v1/items?status=eq.published&select=town&order=id`, { headers: headers({ Range: `${s}-${s + PAGE - 1}` }) })
    .then((x) => (x.ok ? x.json() : x.status === 416 ? [] : Promise.reject(new Error('items ' + x.status))));
  for (let s = 0; s < total; s += PAGE * 10) { // ten requests at a time: the database refuses a burst of 70+
    const batch = [];
    for (let b = s; b < Math.min(s + PAGE * 10, total); b += PAGE) batch.push(one(b));
    for (const part of await Promise.all(batch)) rows.push(...part);
  }
  const n = {};
  for (const it of rows) n[it.town] = (n[it.town] || 0) + 1;
  const out = new Set(Object.keys(n).filter((t) => n[t] > ARCHIVE_MIN));
  const clips = await q('clippings?select=town', { all: true, timeout: 8000 }).catch(() => []);
  for (const c of clips) out.add(c.town);
  return out;
}

module.exports = async (req, res) => {
  const sp = new URL(req.url, S).searchParams;
  const part = sp.get('part') || 'index';

  if (part === 'index') {
    let n = 1; // if the count lookup fails, list one file (an empty file is still a valid sitemap)
    try { n = Math.ceil((await countMemorials()) / CHUNK); } catch (e) { /* keep fallback */ } // 0 = no files at all
    const maps = [`${S}/sitemap-core.xml`];
    for (let i = 1; i <= n; i++) maps.push(`${S}/sitemap-remembrance-${i}.xml`);
    return send(res, '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      maps.map((u) => `  <sitemap><loc>${u}</loc></sitemap>`).join('\n') + '\n</sitemapindex>');
  }

  let towns = {};
  try { towns = await getTowns(); } catch (e) { /* serve what we can */ }

  if (part === 'core') {
    const urls = [S + '/', S + '/province', S + '/milestones', S + '/donors', S + '/community-books', S + '/sell-your-book', S + '/family-history'];
    const provs = new Set();
    let bigArchive = null; // towns whose archive has more than the town page shows (see seo.js ARCHIVE_MIN)
    try { bigArchive = await archiveTowns(); } catch (e) { /* unknown: list every archive, as before */ }
    for (const slug of Object.keys(towns)) {
      urls.push(`${S}/${slug}`);
      if (!bigArchive || bigArchive.has(slug)) urls.push(`${S}/${slug}/archive`);
      const code = Object.keys(PROV_SLUG).find((c) => c === slug.slice(-2).toUpperCase());
      if (code) provs.add(code);
    }
    for (const c of provs) urls.push(`${S}/province/${PROV_SLUG[c]}`);
    // Each town's Cemetery & Remembrance page (towns with at least one name). These stay indexed and link to
    // every memorial page that has content.
    try { for (const t of await memorialTowns()) if (towns[t]) urls.push(`${S}/${t}/remembrance`); } catch (e) { /* skip */ }
    // Sports History pages, only for towns that have teams (empty ones are noindex).
    try {
      const [teams, athletes] = await Promise.all([
        q('teams?status=eq.published&select=town', { all: true, timeout: 8000 }),
        q('athletes?status=eq.published&select=town', { all: true, timeout: 8000 }).catch(() => []),
      ]);
      for (const t of new Set(teams.concat(athletes).map((x) => x.town))) if (towns[t]) urls.push(`${S}/${t}/sports`);
    } catch (e) { /* teams table unavailable: skip */ }
    // Rural municipality pages (Nov 27 2026). Table missing or empty: skip.
    try {
      const rms = await q('rms?hidden=eq.false&select=slug,intro,intro_source', { all: true, timeout: 8000 });
      // Pages with nothing on them are noindex, so keep them out of the sitemap too. If the checks fail, list them all.
      let has = null;
      try {
        has = new Set();
        for (const t of ['rm_town_links', 'rm_places', 'rm_maps', 'rm_first_owners']) {
          const f = t === 'rm_town_links' ? '' : '&status=eq.published';
          const col = t === 'rm_town_links' ? 'towns?rm=not.is.null&select=rm' : `${t}?select=rm${f}`;
          for (const x of await q(col, { all: true, timeout: 8000 })) has.add(x.rm);
        }
      } catch (e) { has = null; }
      const live = rms.filter((r) => !has || has.has(r.slug) || (r.intro && r.intro_source));
      if (live.length) { urls.push(S + '/rm'); for (const r of live) urls.push(`${S}/rm/${r.slug}`); }
    } catch (e) { /* skip */ }
    return send(res, urlset(urls));
  }

  if (part === 'rem') {
    const n = parseInt(sp.get('n'), 10);
    if (!(n >= 1)) { res.statusCode = 404; return res.end('Not found'); }
    const urls = [];
    try {
      const rows = await memorialRows((n - 1) * CHUNK, n * CHUNK);
      for (const m of rows) {
        if (!towns[m.town] || !m.id || m.id.length > MAX_ID) continue;
        urls.push({ loc: `${S}/${m.town}/remembrance/${encodeURIComponent(m.id)}`, lastmod: m.content_updated_at });
      }
    } catch (e) { res.statusCode = 503; return res.end('Temporarily unavailable'); }
    return send(res, urlset(urls));
  }

  res.statusCode = 404;
  res.end('Not found');
};
