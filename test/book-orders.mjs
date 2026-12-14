// Tests the book-orders webhook logic with fake Stripe events and a fake database. Run: node --experimental-strip-types test/book-orders.mjs
import { createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import { handle, orderRow } from '../supabase/functions/book-orders/logic.ts';

const SECRET = 'whsec_test', env = { secret: SECRET, sb: 'http://db', key: 'k' };
const now = Date.now();
const sign = (raw, t = Math.floor(now / 1000), secret = SECRET) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
const accept = { id: '11111111-2222-3333-4444-555555555555', town: 'wapella-sk', name: 'Test Buyer', email: 'b@example.com', pages: 34, addons: { tree: 'abc', remembrance: { all: true, count: 1304 } }, digital_emails: null };
function fakeDb(rows = []) {
  const f = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('/book_accepts?')) return new Response(JSON.stringify(u.includes(accept.id) ? [accept] : []), { status: 200 });
    if (u.includes('/book_orders')) {
      const r = JSON.parse(init.body);
      if (!rows.find((x) => x.stripe_session_id === r.stripe_session_id)) rows.push(r);
      return new Response('', { status: 201 });
    }
    return new Response('nope', { status: 404 });
  };
  return { f, rows };
}
const session = (o = {}) => ({ id: 'cs_live_1', client_reference_id: 'book_wapella-sk_early_paperback', payment_status: 'paid', amount_total: 5798, amount_subtotal: 5498, currency: 'cad',
  customer_details: { email: 'b@example.com', name: 'Test Buyer', phone: '3065551234' },
  collected_information: { shipping_details: { name: 'Test Buyer', address: { line1: '1 Main St', city: 'Wapella', state: 'SK', postal_code: 'S0G 4Z0', country: 'CA' } } },
  metadata: { accept: accept.id, town: 'wapella-sk', edition: 'paperback', pages: '34' }, ...o });
const post = (ev, sig, db) => handle(new Request('http://x', { method: 'POST', body: ev, headers: sig ? { 'stripe-signature': sig } : {} }), env, db.f, now);
const evt = (s, type = 'checkout.session.completed') => JSON.stringify({ type, data: { object: s } });

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok  ', name); };

await t('paid book order is recorded with buyer, shipping, add-ons', async () => {
  const db = fakeDb(), raw = evt(session()), r = await post(raw, sign(raw), db);
  assert.equal(r.status, 200); assert.equal(db.rows.length, 1);
  const o = db.rows[0];
  assert.equal(o.town, 'wapella-sk'); assert.equal(o.edition, 'paperback'); assert.equal(o.buyer_name, 'Test Buyer');
  assert.equal(o.amount_cents, 5798); assert.equal(o.ship.line1, '1 Main St'); assert.equal(o.ship.postal, 'S0G 4Z0'); assert.equal(o.phone, '3065551234');
  assert.deepEqual(o.addons, accept.addons); assert.equal(o.copies, 1); assert.equal(o.accept_id, accept.id);
});
await t('same event twice makes ONE row', async () => {
  const db = fakeDb(), raw = evt(session());
  await post(raw, sign(raw), db); await post(raw, sign(raw), db); assert.equal(db.rows.length, 1);
});
await t('bad signature, wrong secret, old timestamp and missing header are all refused and write nothing', async () => {
  const db = fakeDb(), raw = evt(session());
  for (const sig of ['t=1,v1=abc', sign(raw, Math.floor(now / 1000), 'whsec_other'), sign(raw, Math.floor(now / 1000) - 3600), null]) {
    const r = await post(raw, sig, db); assert.equal(r.status, 400);
  }
  const tampered = raw.replace('5798', '1'); assert.equal((await post(tampered, sign(raw), db)).status, 400);
  assert.equal(db.rows.length, 0);
});
await t('not-paid sessions and non-book sessions are ignored', async () => {
  const db = fakeDb();
  let raw = evt(session({ payment_status: 'unpaid' })); assert.equal((await post(raw, sign(raw), db)).body.waiting, 'unpaid');
  raw = evt(session({ client_reference_id: 'hp_' + 'a'.repeat(24) })); assert.equal((await post(raw, sign(raw), db)).body.ignored, 'not a book order');
  raw = evt(session(), 'invoice.paid'); assert.equal((await post(raw, sign(raw), db)).body.ignored, 'invoice.paid');
  assert.equal(db.rows.length, 0);
});
await t('delayed-payment success event also records', async () => {
  const db = fakeDb(), raw = evt(session(), 'checkout.session.async_payment_succeeded'); await post(raw, sign(raw), db); assert.equal(db.rows.length, 1);
});
await t('digital order: one copy per typed email; no shipping', async () => {
  const a2 = { ...accept, digital_emails: ['a@x.ca', 'b@x.ca', 'c@x.ca'] };
  const row = orderRow(session({ collected_information: null, metadata: { accept: accept.id, edition: 'digital', copies: '3' } }), a2);
  assert.equal(row.copies, 3); assert.deepEqual(row.send_to, ['a@x.ca', 'b@x.ca', 'c@x.ca']); assert.equal(row.ship, null);
});
await t('older one-book checkout (no accept row): copies worked out from price', async () => {
  const row = orderRow(session({ metadata: { town: 'wapella-sk', edition: 'hardcover', pages: '60', price_cents: '6999' }, amount_subtotal: 20997, amount_total: 20997 }), null);
  assert.equal(row.copies, 3); assert.equal(row.accept_id, null); assert.equal(row.buyer_name, 'Test Buyer');
});
await t('missing accept row or junk accept id does not crash', async () => {
  const db = fakeDb(), raw = evt(session({ metadata: { accept: 'not-a-uuid', town: 'wapella-sk', edition: 'paperback' } })); const r = await post(raw, sign(raw), db);
  assert.equal(r.status, 200); assert.equal(db.rows[0].town, 'wapella-sk'); assert.equal(db.rows[0].accept_id, null);
});
await t('database failure returns 500 so Stripe retries', async () => {
  const raw = evt(session()); const r = await handle(new Request('http://x', { method: 'POST', body: raw, headers: { 'stripe-signature': sign(raw) } }), env, async (u) => String(u).includes('book_accepts') ? new Response('[]') : new Response('boom', { status: 500 }), now);
  assert.equal(r.status, 500);
});
await t('no secret configured -> 503; GET -> 405', async () => {
  const raw = evt(session()); assert.equal((await handle(new Request('http://x', { method: 'POST', body: raw }), { ...env, secret: '' }, fetch, now)).status, 503);
  assert.equal((await handle(new Request('http://x'), env, fetch, now)).status, 405);
});
console.log(`\n${n} tests passed`);
