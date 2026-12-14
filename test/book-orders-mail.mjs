// Order emails: run with node --experimental-strip-types test/book-orders-mail.mjs   (writes previews to /tmp/mail-preview)
import { createHmac } from 'node:crypto'; import fs from 'node:fs'; import assert from 'node:assert/strict';
import { handle } from '../supabase/functions/book-orders/logic.ts';
import { confirmationMail, adminMail } from '../supabase/functions/book-orders/mail.ts';
const SECRET = 'whsec_test', now = Date.now();
const env = { secret: SECRET, sb: 'http://db', key: 'k', mail: { key: 'rk', from: 'TownTales <books@towntales.ca>', adminTo: 'towntalesinfo@gmail.com' } };
const sign = (raw) => { const t = Math.floor(now / 1000); return `t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex')}`; };
const AID = '11111111-2222-3333-4444-555555555555', TREE = '22222222-2222-2222-2222-222222222222';
function world({ accept, resendFails = false } = {}) {
  const w = { orders: [], sent: [], patches: [] };
  w.f = async (url, init = {}) => {
    const u = decodeURIComponent(String(url));
    if (u.startsWith('https://api.resend.com')) { const b = JSON.parse(init.body); if (resendFails) return new Response('boom', { status: 500 }); w.sent.push({ auth: init.headers.Authorization, ...b }); return new Response('{}', { status: 200 }); }
    if (u.includes('/book_accepts?')) return new Response(JSON.stringify([accept]), { status: 200 });
    if (u.includes('/towns?')) return new Response(JSON.stringify([{ name: 'Wapella' }]));
    if (u.includes('/family_trees?')) return new Response(JSON.stringify([{ title: 'The Nixon Tree' }]));
    if (u.includes('/book_orders') && init.method === 'POST') { const r = JSON.parse(init.body); if (w.orders.find((x) => x.stripe_session_id === r.stripe_session_id)) return new Response('[]', { status: 201 }); const row = { id: 'o' + (w.orders.length + 1), ...r }; w.orders.push(row); return new Response(JSON.stringify([row]), { status: 201 }); }
    if (u.includes('/book_orders?id=eq.') && init.method === 'PATCH') { w.patches.push(JSON.parse(init.body)); return new Response(null, { status: 204 }); }
    return new Response('?', { status: 404 });
  };
  return w;
}
const acc = (o = {}) => ({ id: AID, town: 'wapella-sk', name: 'Pat Smith', email: 'pat@x.ca', pages: 34, addons: { tree: TREE, history: 'Nixon', remembrance: { all: true, count: 1304 } }, digital_emails: null, ...o });
const sess = (o = {}) => ({ id: 'cs_1', client_reference_id: 'book_wapella-sk_early_paperback', payment_status: 'paid', amount_total: 11796, currency: 'cad', customer_details: { email: 'pat@x.ca', phone: '3065551234' },
  collected_information: { shipping_details: { name: 'Pat Smith', address: { line1: '1 Main St', city: 'Wapella', state: 'SK', postal_code: 'S0G 4Z0', country: 'CA' } } }, metadata: { accept: AID, town: 'wapella-sk', edition: 'paperback', pages: '34' }, ...o });
const post = (s, w, e = env) => { const raw = JSON.stringify({ type: 'checkout.session.completed', data: { object: s } }); return handle(new Request('http://x', { method: 'POST', body: raw, headers: { 'stripe-signature': sign(raw) } }), e, w.f, now); };
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok  ', name); };

await t('a new paid order sends the buyer one confirmation and Travis one notice, and records that it was sent', async () => {
  const w = world({ accept: acc() }); const r = await post(sess(), w);
  assert.equal(r.status, 200); assert.equal(w.sent.length, 2);
  const [b, a] = w.sent;
  assert.deepEqual(b.to, ['pat@x.ca']); assert.equal(b.from, 'TownTales <books@towntales.ca>'); assert.equal(b.reply_to, 'towntalesinfo@gmail.com'); assert.equal(b.auth, 'Bearer rk');
  assert.deepEqual(a.to, ['towntalesinfo@gmail.com']); assert.equal(w.patches.length, 1); assert.ok(w.patches[0].confirm_sent_at);
  for (const need of ['Hi Pat', 'Wapella', 'Paperback', 'The Nixon Tree', 'Nixon family', '1,304 names', '1 Main St', 'S0G 4Z0', '$117.96 CAD', 'about 34 pages', '4 to 6 weeks', 'before it goes to print', 'photos within 14 days of delivery', 'as it stands today', 'Reply to this email'.toLowerCase().replace('reply to this email', 'reply to this email')]) assert.ok((b.text + b.html).toLowerCase().includes(need.toLowerCase()), 'missing: ' + need);
  assert.ok(!/replace it free|we replace/i.test(b.text + b.html), 'no replacement promise in the email');
  fs.mkdirSync('/tmp/mail-preview', { recursive: true }); fs.writeFileSync('/tmp/mail-preview/paperback.html', b.html); fs.writeFileSync('/tmp/mail-preview/paperback.txt', `Subject: ${b.subject}\n\n${b.text}`); fs.writeFileSync('/tmp/mail-preview/admin.txt', `Subject: ${a.subject}\n\n${a.text}`);
});
await t('the same Stripe event twice sends nothing the second time', async () => {
  const w = world({ accept: acc() }); await post(sess(), w); await post(sess(), w); assert.equal(w.sent.length, 2); assert.equal(w.orders.length, 1);
});
await t('digital with 3 emails: lists each address, no shipping, says PDF', async () => {
  const w = world({ accept: acc({ pages: 17, addons: null, digital_emails: ['a@x.ca', 'b@x.ca', 'c@x.ca'] }) });
  await post(sess({ collected_information: null, amount_total: 5997, metadata: { accept: AID, town: 'wapella-sk', edition: 'digital', copies: '3', pages: '17' } }), w);
  const b = w.sent[0]; assert.deepEqual(b.to, ['pat@x.ca']);
  for (const need of ['Digital edition (PDF), 3 copies', 'a@x.ca', 'b@x.ca', 'c@x.ca', 'each address above', 'email the PDF']) assert.ok((b.text).includes(need), 'missing: ' + need);
  assert.ok(!/Shipping to|4 to 6 weeks/.test(b.text)); fs.writeFileSync('/tmp/mail-preview/digital.txt', `Subject: ${b.subject}\n\n${b.text}`);
});
await t('a name with HTML in it cannot inject markup', async () => {
  const w = world({ accept: acc({ name: '<script>x</script> Pat', addons: null }) }); await post(sess(), w);
  assert.ok(!w.sent[0].html.includes('<script>') && w.sent[0].html.includes('&lt;script&gt;'));
});
await t('if Resend fails the order is still saved and Stripe still gets a 200', async () => {
  const w = world({ accept: acc(), resendFails: true }); const r = await post(sess(), w); assert.equal(r.status, 200); assert.equal(w.orders.length, 1); assert.equal(w.patches.length, 0);
});
await t('no email key set: order saved, nothing sent, 200', async () => {
  const w = world({ accept: acc() }); const r = await post(sess(), w, { ...env, mail: { ...env.mail, key: '' } }); assert.equal(r.status, 200); assert.equal(w.sent.length, 0); assert.equal(w.orders.length, 1);
});
await t('unpaid or non-book sessions send nothing', async () => {
  const w = world({ accept: acc() }); await post(sess({ payment_status: 'unpaid' }), w); await post(sess({ client_reference_id: 'donate_general' }), w); assert.equal(w.sent.length, 0);
});
await t('admin notice is short and links to the Orders tab', async () => {
  const m = adminMail({ edition: 'hardcover', copies: 2, amount_cents: 13998, currency: 'cad', buyer_name: 'Lee', email: 'l@x.ca' }, 'Wapella'); assert.match(m.subject, /New book order: Wapella \(Hardcover\)/); assert.match(m.text, /Hardcover x 2.*\$139\.98 CAD/); assert.match(m.text, /#admin/);
});
console.log(`\n${n} tests passed`);
