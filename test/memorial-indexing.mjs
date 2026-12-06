// Dec 6 2026: memorial pages index only with content; the sitemap lists only those. Usage: node test/memorial-indexing.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { mockFetch } = require('./fixtures');
globalThis.fetch = mockFetch;
const rem = require('../api/remembrance'), sitemap = require('../api/sitemap');

const call = (handler, url) => new Promise((resolve) => {
  const headers = {}; let body = '';
  const res = { statusCode: 200, setHeader(k, v) { headers[k.toLowerCase()] = v; }, getHeader(k) { return headers[k.toLowerCase()]; },
    end(c) { if (c != null) body += c; resolve({ status: res.statusCode, headers, body }); } };
  Promise.resolve(handler({ url, headers: {} }, res)).catch((e) => resolve({ status: 'THREW', body: e.stack }));
});
const robots = (html) => (html.match(/<meta name="robots" content="([^"]*)">/) || [])[1] || '';
let fails = 0;
const t = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n   ', e.message); } };

await t('name-only memorial is noindex,follow', async () => {
  const r = await call(rem, '/api/remembrance?slug=wapella-sk&id=wap-0002');
  assert.equal(r.status, 200);
  assert.equal(robots(r.body), 'noindex,follow');
});
for (const [id, why] of [['wap-0001', 'Honour Page'], ['wap-0003', 'photo'], ['wap-0004', 'biography note']]) {
  await t(`memorial with ${why} is index,follow`, async () => {
    const r = await call(rem, `/api/remembrance?slug=wapella-sk&id=${id}`);
    assert.equal(robots(r.body), 'index,follow');
  });
}
await t('town remembrance page stays indexable and links every page with content', async () => {
  const r = await call(rem, '/api/remembrance?slug=wapella-sk');
  assert.equal(r.status, 200);
  assert.equal(robots(r.body), '');
  const block = r.body.split('id="stories"')[1].split('</section>')[0];
  for (const id of ['wap-0001', 'wap-0003', 'wap-0004']) assert.ok(block.includes(`/wapella-sk/remembrance/${id}"`), id);
  assert.ok(!block.includes('/wapella-sk/remembrance/wap-0002"'));
});
await t('town with no content pages has no stories section', async () => {
  const r = await call(rem, '/api/remembrance?slug=moose-jaw-sk');
  assert.equal(r.status, 200);
  assert.ok(!r.body.includes('id="stories"'));
});
await t('sitemap index lists one remembrance file for 3 content pages', async () => {
  const r = await call(sitemap, '/api/sitemap');
  assert.ok(r.body.includes('/sitemap-core.xml'));
  assert.ok(r.body.includes('/sitemap-remembrance-1.xml'));
  assert.ok(!r.body.includes('/sitemap-remembrance-2.xml'));
});
await t('remembrance sitemap lists only pages with content, with lastmod', async () => {
  const r = await call(sitemap, '/api/sitemap?part=rem&n=1');
  const locs = [...r.body.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(locs.sort(), ['wap-0001', 'wap-0003', 'wap-0004', 'wap-0005'].map((id) => `https://www.towntales.ca/wapella-sk/remembrance/${id}`));
  assert.ok(r.body.includes('<lastmod>2026-11-21</lastmod>'));
  assert.ok(!r.body.includes('/remembrance</loc>'), 'town index pages belong in sitemap-core');
});
await t('an old remembrance file number past the end is empty', async () => {
  const r = await call(sitemap, '/api/sitemap?part=rem&n=7');
  assert.equal(r.status, 200);
  assert.ok(!r.body.includes('<url>'));
});
await t('sitemap-core lists town /remembrance pages for towns with names', async () => {
  const r = await call(sitemap, '/api/sitemap?part=core');
  assert.ok(r.body.includes('<loc>https://www.towntales.ca/wapella-sk/remembrance</loc>'));
  assert.ok(r.body.includes('<loc>https://www.towntales.ca/moose-jaw-sk/remembrance</loc>'));
  assert.ok(!r.body.includes('<loc>https://www.towntales.ca/baddeck-ns/remembrance</loc>'));
});
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
