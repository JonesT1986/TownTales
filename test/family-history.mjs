// Family history pages against fake data (no network). Usage: node test/family-history.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert';
const require = createRequire(import.meta.url);
const towns = [{ slug: 'wapella-sk', name: 'Wapella', prov: 'SK' }];
let items = [];
const asked = [];
global.fetch = async (u) => {
  asked.push(String(u));
  const rows = /\/towns\?/.test(u) ? (/slug=eq\.wapella-sk/.test(u) ? towns : []) : items;
  return { ok: true, status: 200, json: async () => rows, text: async () => '' };
};
const h = require('../api/_family-history.js');
const call = (url) => new Promise((resolve) => {
  let status = 200;
  h({ url }, { set statusCode(v) { status = v; }, get statusCode() { return status; }, setHeader() {}, end: (body) => resolve({ status, body }) });
});

assert.equal(h.cleanName('  The  Smith  Family '), 'Smith');
let r = await call('/api/extra?kind=history');
assert.equal(r.status, 200); assert.match(r.body, /data-tt-famhistory/); assert.doesNotMatch(r.body, /Families on TownTales/);
r = await call('/api/extra?kind=history&slug=wapella-sk&name=smith');
assert.match(r.body, /The Smith family of Wapella/); assert.match(r.body, /name="robots" content="noindex"/);
items = [{ id: '1', town: 'wapella-sk', family: "O'Brien", title: '<script>x</script>', body: '<img src=x onerror=1>', image_url: 'javascript:alert(1)', contributor: 'Ann' }];
r = await call("/api/extra?kind=history&slug=wapella-sk&name=" + encodeURIComponent("O'Brien"));
assert.doesNotMatch(r.body, /<script>x|<img src=x|javascript:alert/); assert.doesNotMatch(r.body, /content="noindex"/);
r = await call('/api/extra?kind=history&slug=wapella-sk&name=' + encodeURIComponent('Sm%_th'));
assert.ok(asked.some((u) => u.includes('family=ilike.Sm%5C%25%5C_th')), 'wildcards are escaped');
r = await call('/api/extra?kind=history&slug=nowhere-sk'); assert.equal(r.status, 404);
console.log('family history: all checks passed');
