// Old town names (old-names.json): addresses, titles, page text and search all lead to the merged town.
const assert = require('assert');
const OLD = require('../old-names.json'), V = require('../vercel.json');
const errs = []; const ce = console.error; console.error = (...a) => { errs.push(a.join(' ')); };
const towns = [['tantramar-nb', 'Tantramar', 'NB'], ['capacadie-nb', 'Cap-Acadie', 'NB'], ['nashwaak-nb', 'Nashwaak', 'NB'], ['stanley-bc', 'Stanley', 'BC'], ['saintjerome-qc', 'Saint-Jérôme', 'QC']].map(([slug, name, prov]) => ({ slug, name, prov, est: '', hidden: false }));
global.fetch = (u) => Promise.resolve(new Response(JSON.stringify(/\/towns\?/.test(u) && !/rms!/.test(u) ? towns : []), { status: 200 }));
const call = (h, url) => new Promise((ok, no) => { const res = { statusCode: 200, setHeader() {}, getHeader() {}, removeHeader() {}, end(b) { ok({ status: res.statusCode, body: String(b) }); } }; Promise.resolve(h({ url, headers: {} }, res)).catch(no); });
(async () => {
  // every old name has an address that goes to its merged town, no loops, and nothing extra
  for (const [s, o] of Object.entries(OLD)) {
    assert(!OLD[o.to], s + ' leads to another old name');
    // two rules each: a single "/:path*" rule sends /sackville-nb to /tantramar-nb/ (extra slash), which is not found
    for (const p of ['', '/:path+']) assert(V.redirects.some((r) => r.source === `/${s}${p}` && r.destination === `/${o.to}${p}` && r.permanent === false), s + p);
    assert(!V.redirects.some((r) => /:path\*/.test(r.source)));
  }
  const homes = new Set(Object.values(OLD).map((o) => o.to));
  for (const r of V.redirects) { assert(homes.has(r.destination.split('/')[1]), r.destination); assert(!homes.has(r.source.split('/')[1]), r.source); }

  const html = require('../api/_app').getApp();
  assert.deepEqual(errs.filter((e) => /patch skipped|old names/.test(e)), [], 'every patch still fits app.html');
  for (const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new (require('vm').Script)(m[1]);

  const p = await call(require('../api/seo'), '/api/seo?slug=tantramar-nb');
  assert(p.body.includes('<title>Tantramar (Sackville, Dorchester), New Brunswick — History | TownTales</title>'));
  assert(p.body.includes('This page includes Sackville and Dorchester.'));
  const other = await call(require('../api/seo'), '/api/seo?slug=stanley-bc');
  assert(other.body.includes('<title>Stanley, British Columbia — History, Archive and Timeline | TownTales</title>') && !other.body.includes('<p><b>This page includes'));
  const pv = await call(require('../api/province'), '/api/province?name=new-brunswick');
  assert(pv.body.includes('includes Sackville and Dorchester'));
  console.error = ce; console.log('old names: all checks pass (' + Object.keys(OLD).length + ' names, ' + V.redirects.length + ' addresses)');
})().catch((e) => { console.error = ce; console.error(e, errs.slice(0, 5)); process.exit(1); });
