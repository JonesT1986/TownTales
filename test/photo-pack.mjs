// 50 more family photos for $29.99: the payment page and what happens after Stripe says it is paid. Run: node --experimental-strip-types test/photo-pack.mjs
import { createHmac } from 'node:crypto'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
import { handle } from '../supabase/functions/book-orders/logic.ts';
const T = '11111111-2222-3333-4444-555555555555', S = 'whsec_test', now = Date.now();
function world({ tree = true, failOrder = false } = {}) {
  const w = { packs: [], orders: [], mails: [], patches: 0, failOrder };
  w.f = async (url, init = {}) => {
    const u = String(url), j = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
    if (u.includes('api.resend.com')) { w.mails.push(JSON.parse(init.body)); return j({}); }
    if (u.includes('/family_trees?')) return j(tree && u.includes(T) ? [{ id: T, slug: 'the-jones-1', title: 'The Jones family' }] : []);
    const list = u.includes('/family_photo_packs') ? w.packs : u.includes('/book_orders') ? w.orders : null; assert(list, u);
    if (init.method === 'PATCH') { w.patches++; return j([]); }
    if (list === w.orders && w.failOrder) return j({}, 500);
    const r = JSON.parse(init.body); if (list.some((x) => x.stripe_session_id === r.stripe_session_id)) return j([]);
    list.push(r); return j([{ id: 'x', ...r }], 201);
  }; return w;
}
const env = { secret: S, sb: 'http://db', key: 'k', mail: { key: 'r', from: 'f', adminTo: 'admin@x.ca' } };
const sess = (o = {}) => ({ id: 'cs_1', client_reference_id: 'famphotos_' + T, payment_status: 'paid', amount_total: 2999, currency: 'cad', customer_details: { email: 'b@x.ca', name: 'Bea' }, metadata: { tree: T, photos: '50' }, ...o });
const send = (w, s) => { const raw = JSON.stringify({ type: 'checkout.session.completed', data: { object: s } }), t = Math.floor(now / 1000); return handle(new Request('http://x', { method: 'POST', body: raw, headers: { 'stripe-signature': `t=${t},v1=${createHmac('sha256', S).update(`${t}.${raw}`).digest('hex')}` } }), env, w.f, now); };
let w = world(); await send(w, sess()); await send(w, sess());
assert.equal(w.packs.length, 1); assert.equal(w.packs[0].tree, T); assert.equal(w.packs[0].photos, 50); assert.equal(w.orders.length, 1); assert(w.orders[0].done_at); assert.equal(w.orders[0].amount_cents, 2999);
assert.deepEqual(w.mails.map((m) => m.to[0]), ['b@x.ca', 'admin@x.ca']); assert(/\$29\.99 CAD/.test(w.mails[0].text) && /fam-edit-the-jones-1/.test(w.mails[0].text));
w = world(); await send(w, sess({ payment_status: 'unpaid' })); assert.equal(w.packs.length, 0);
w = world({ failOrder: true }); assert.equal((await send(w, sess())).status, 500); w.failOrder = false; assert.equal((await send(w, sess())).status, 200); assert.equal(w.packs.length, 1); assert.equal(w.orders.length, 1); assert.equal(w.mails.length, 2);
w = world({ tree: false }); await send(w, sess()); assert.equal(w.packs[0].tree, null); assert.equal(w.orders[0].done_at, null); assert(/Refund/.test(w.orders[0].note)); assert.equal(w.mails.length, 1);
// the payment page
process.env.STRIPE_SECRET_KEY = 'rk_test_abc'; const page = createRequire(import.meta.url)('../api/_photo-pack.js');
const go = async (path, known = true) => { const out = {}, sent = []; globalThis.fetch = async (u, i) => { if (String(u).includes('stripe.com')) { sent.push(new URLSearchParams(i.body.toString())); return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/x' })); } return new Response(JSON.stringify(known ? { id: T, slug: 'the-jones-1', title: 'The Jones family' } : null)); };
  await page({ url: path }, { setHeader: (k, v) => (out[k] = v), end: () => {}, set statusCode(v) { out.s = v; } }); return { out, sent }; };
let r = await go('/api/extra?kind=photopack&tree=' + T + '&price=1'); assert.equal(r.out.Location, 'https://checkout.stripe.com/x');
const b = Object.fromEntries(r.sent[0]); assert.equal(b['line_items[0][price_data][unit_amount]'], '2999'); assert.equal(b['line_items[0][price_data][currency]'], 'cad'); assert.equal(b['metadata[tree]'], T); assert.equal(b.client_reference_id, 'famphotos_' + T); assert.equal(b.mode, 'payment');
r = await go('/api/extra?kind=photopack&tree=nope'); assert.equal(r.sent.length, 0); r = await go('/api/extra?kind=photopack&tree=' + T, false); assert.equal(r.sent.length, 0); assert.equal(r.out.Location, '/#families');
console.log('photo pack: all checks passed');
