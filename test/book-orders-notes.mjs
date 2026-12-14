// Notes-pages orders: webhook record + emails. Run: node --experimental-strip-types test/book-orders-notes.mjs
import assert from 'node:assert/strict';
import { orderRow } from '../supabase/functions/book-orders/logic.ts';
import { confirmationMail, adminMail, addonLines } from '../supabase/functions/book-orders/mail.ts';
const accept = { id: 'a1', town: 'langbank-sk', name: 'B', email: 'b@example.com', pages: 17, addons: { tree: 'abc' } };
const s = (md) => ({ id: 'cs_1', payment_status: 'paid', amount_total: 7349, currency: 'cad', customer_details: { email: 'b@example.com' },
  collected_information: { shipping_details: { name: 'B', address: { line1: '1 Main St', city: 'Langbank', state: 'SK', postal_code: 'S0G 2X0', country: 'CA' } } },
  metadata: { accept: 'a1', town: 'langbank-sk', edition: 'hardcover', pages: '17', ...md } });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ', name); };
t('notes pages are recorded next to the other add-ons', () => {
  const o = orderRow(s({ notes_pages: '7' }), accept);
  assert.equal(o.edition, 'hardcover'); assert.equal(o.pages, 17); assert.deepEqual(o.addons, { tree: 'abc', notes_pages: 7 });
  assert.deepEqual(accept.addons, { tree: 'abc' }, 'saved accept row not changed');
});
t('works with no other add-ons', () => { const o = orderRow(s({ notes_pages: '7' }), { ...accept, addons: {} }); assert.deepEqual(o.addons, { notes_pages: 7 }); });
t('order without notes is unchanged', () => { const o = orderRow(s({}), accept); assert.deepEqual(o.addons, accept.addons); });
t('junk notes values are ignored', () => { for (const v of ['0', '-3', 'abc', '9999', '']) assert.deepEqual(orderRow(s({ notes_pages: v }), accept).addons, accept.addons, v); });
t('buyer email says what the notes pages are', () => {
  const o = orderRow(s({ notes_pages: '7' }), { ...accept, addons: {} });
  const m = confirmationMail(o, 'Langbank', null), txt = m.html.replace(/<[^>]+>/g, ' ');
  assert(/7 lined Notes and Memories pages/.test(txt) && /24-page minimum/.test(txt) && /about 17 pages/.test(txt) && /Hardcover/.test(txt), txt);
  assert(!/replace|refund|free/i.test(txt.replace(/Shipping in Canada is free/, '')), 'no promises added');
});
t('your notice email stays short and points to the Orders tab', () => {
  const o = orderRow(s({ notes_pages: '7' }), { ...accept, addons: {} });
  assert(/Orders tab/.test(adminMail(o, 'Langbank').text));
});
t('no notes line when none', () => assert.deepEqual(addonLines({ tree: 'x' }, 'T'), ['Family tree page: T']));
console.log(n + ' checks passed');
