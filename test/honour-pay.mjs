// Honour Page payment: $9.99, priced on the server. Run: node test/honour-pay.mjs
import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
process.env.STRIPE_SECRET_KEY = 'rk_test_abc'; const pay = createRequire(import.meta.url)('../api/_honour-pay.js'), id = 'hp_' + 'a'.repeat(24);
let sent = [], fail = 0; globalThis.fetch = async (u, i) => { sent.push(Object.fromEntries(new URLSearchParams(i.body.toString()))); return new Response(JSON.stringify(sent.length <= fail ? { error: { message: 'tax' } } : { url: 'https://checkout.stripe.com/x' }), { status: sent.length <= fail ? 400 : 200 }); };
const go = async (body, method = 'POST', f = 0) => { sent = []; fail = f; let o = {}; await pay({ method, body }, { setHeader() {}, end: (b) => (o.b = JSON.parse(b)), set statusCode(v) { o.s = v; } }); return o; };
let r = await go({ id, email: 'b@x.ca', price: 1, back: '/wapella-sk/remembrance/wap-1/honour' }); assert.equal(r.b.url, 'https://checkout.stripe.com/x');
const s = sent[0]; assert.equal(s['line_items[0][price_data][unit_amount]'], '999'); assert.equal(s.client_reference_id, id); assert.equal(s.customer_email, 'b@x.ca'); assert.equal(s.cancel_url, 'https://www.towntales.ca/wapella-sk/remembrance/wap-1/honour'); assert.equal(s.success_url, 'https://www.towntales.ca/honour/thanks'); assert(/up to 5 photos/.test(s['line_items[0][price_data][product_data][description]']));
await go({ id, back: 'https://evil.com' }); assert(!/evil/.test(sent[0].cancel_url)); assert.equal((await go({ id }, 'POST', 1)).s, 200); assert.equal((await go({ id }, 'POST', 2)).s, 502);
assert.equal((await go({ id: 'x' })).s, 400); assert.equal(sent.length, 0); assert.equal((await go({}, 'GET')).s, 405); r = await go(JSON.stringify({ id })); assert.equal(r.s, 200);
console.log('honour payment: all checks passed');
