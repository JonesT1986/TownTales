// Dec 6 2026: "Create this page" form and approved biography / family on memorial pages. Usage: node test/create-page.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { mockFetch } = require('./fixtures');
globalThis.fetch = mockFetch;
process.env.HONOUR_PAYMENT_LINK = 'https://buy.stripe.com/test_abc123'; process.env.STRIPE_SECRET_KEY = 'rk_test_abc';
const rem = require('../api/remembrance');

const call = (url) => new Promise((resolve) => {
  let body = '';
  const res = { statusCode: 200, setHeader() {}, end(c) { if (c != null) body += c; resolve({ status: res.statusCode, body }); } };
  Promise.resolve(rem({ url, headers: {} }, res)).catch((e) => resolve({ status: 'THREW', body: e.stack }));
});
const page = (id) => call(`/api/remembrance?slug=wapella-sk&id=${id}`);
const robots = (html) => (html.match(/<meta name="robots" content="([^"]*)">/) || [])[1] || '';
let fails = 0;
const t = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n   ', e.message); } };

await t('name-only page: photo form open, with photo field, noindex', async () => {
  const r = await page('wap-0002');
  assert.match(r.body, /<details class="rm-create" id="create" open>/);
  assert.match(r.body, /<span class="btn">Add Mary's photo<\/span>/);
  assert.ok(r.body.includes('id="cp-file"'));
  assert.ok(r.body.includes('maxlength="500"'));
  assert.ok(!r.body.includes('data-tt-memphoto'), 'old one-photo form is replaced');
  assert.ok(r.body.includes('id="honour"'), 'Honour Page offer still shown');
  assert.equal(robots(r.body), 'noindex,follow');
});
await t('page with a photo: "Add to" form, closed, no photo field', async () => {
  const r = await page('wap-0003');
  assert.match(r.body, /<details class="rm-create" id="create">/);
  assert.match(r.body, /Add to William&#39;s page|Add to William's page/);
  assert.ok(!r.body.includes('id="cp-file"'));
});
await t('Honour Page: no free-photo field', async () => {
  const r = await page('wap-0001');
  assert.ok(!r.body.includes('id="cp-file"'));
  assert.ok(r.body.includes('data-tt-mempage'));
});
await t('approved biography and family show, escaped, with byline; page indexable', async () => {
  const r = await page('wap-0005');
  assert.ok(r.body.includes('<h2>About James</h2>'));
  assert.ok(r.body.includes('Came west from Ontario in 1906'));
  assert.ok(r.body.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!r.body.includes('<script>alert(1)</script>'));
  assert.ok(r.body.includes('<h2>Family</h2>'));
  assert.ok(r.body.includes('Shared by Ruth Irvine, granddaughter · Source: Family memory'));
  assert.equal(robots(r.body), 'index,follow');
  assert.match(r.body, /<meta name="description" content="[^"]*Came west from Ontario/);
});
await t('pending addition is not shown', async () => {
  const r = await page('wap-0006');
  assert.ok(!r.body.includes('Still waiting for review'));
  assert.ok(!r.body.includes('rm-bio'));
  assert.equal(robots(r.body), 'noindex,follow');
});
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
