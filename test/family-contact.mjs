// "Message this family". No network. Run: node --experimental-strip-types test/family-contact.mjs
import assert from 'node:assert/strict';
import { handle } from '../supabase/functions/family-contact/logic.ts';
const env = { sb: 'https://x.supabase.co', key: 'srv', mail: { key: 'rk', from: 'TownTales <books@towntales.ca>' } };
const ID = 'aaaaaaaa-0000-4000-8000-000000000001', OWNER = 'u-owner';
const good = { action: 'send', tree: 'the-smiths', name: 'Sam <b>Reid', email: 'Sam@Example.com', message: 'My gran was a Smith <script>', secs: 20 };
async function run(body, o = {}) {
  const calls = [], log = o.log || { id: ID, tree: 't1', from_name: 'Sam Reid', from_email: 'sam@example.com', number_sent_at: null };
  const ok = (b, s = 200) => ({ ok: s < 300, status: s, json: async () => b });
  const f = async (u, q = {}) => { u = String(u); const m = q.method || 'GET'; calls.push({ u, m, b: q.body ? JSON.parse(q.body) : null });
    if (u.includes('resend.com')) return ok({}, o.mailFail ? 500 : 200);
    if (u.includes('/auth/v1/admin/users/')) return ok({ id: OWNER, email: 'owner@secret.ca' });
    if (u.endsWith('/auth/v1/user')) return q.headers.Authorization === 'Bearer good' ? ok({ id: OWNER, email: 'owner@secret.ca' }) : q.headers.Authorization === 'Bearer other' ? ok({ id: 'someone', email: 'z@z.ca' }) : ok({}, 401);
    if (u.includes('family_contact_log')) { if (m === 'POST') return ok([{ id: ID }], 201); if (m !== 'GET') return ok({}); if (o.dbFail) return ok({}, 500);
      if (u.includes('?id=eq.')) return ok([log]);
      const t = u.includes('&tree=eq.'), e = u.includes('&from_email='), n = o.count || {}; return ok(Array(t && e ? n.same || 0 : t ? n.tree || 0 : e ? n.email || 0 : n.ip || 0).fill({ id: 1 })); }
    if (u.includes('family_contact?')) return ok(o.off ? [] : [{ phone: o.phone === undefined ? '306-555-0123' : o.phone }]);
    if (u.includes('family_trees?')) return ok(o.noTree || (u.includes('owner=eq.') && !u.includes('owner=eq.' + OWNER)) ? [] : [{ id: 't1', slug: 'the-smiths', title: 'The Smiths', owner: OWNER, owner_name: 'Ann Smith' }]);
    return ok([]); };
  const r = await handle(new Request('https://x/', { method: 'POST', headers: { authorization: o.auth || '', 'x-forwarded-for': '1.2.3.4' }, body: JSON.stringify(body) }), env, f);
  return { r, calls, mails: calls.filter((c) => c.u.includes('resend')).map((c) => c.b) };
}
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok  ', name); };
await t('goes to the builder, replies go to the visitor, nothing private comes back', async () => {
  const { r, mails } = await run(good); assert.deepEqual(r, { status: 200, body: { ok: true } }); assert.equal(mails.length, 1);
  assert.deepEqual(mails[0].to, ['owner@secret.ca']); assert.equal(mails[0].reply_to, 'Sam bReid <sam@example.com>');
  assert(!/<script>/.test(mails[0].html) && /&lt;script&gt;/.test(mails[0].html)); assert(mails[0].html.includes('#fam-number-' + ID));
  assert(!(mails[0].html + mails[0].text).includes('555-0123'), 'number is not in the email, which gets quoted in replies'); });
await t('no phone link when no number is saved', async () => { const { mails } = await run(good, { phone: null }); assert(!mails[0].html.includes('fam-number')); });
await t('off, or no such tree: refused and no email', async () => { for (const o of [{ off: 1 }, { noTree: 1 }]) { const { r, mails } = await run(good, o); assert.equal(r.status, 404); assert.equal(mails.length, 0); } });
await t('bots and bad forms send nothing', async () => { for (const x of [{ hp: 'x' }, { secs: 1 }, { name: '' }, { email: 'nope' }, { email: 'a@b.ca>,x@y.ca' }, { message: 'hi' }, { message: 'see http://a.ca http://b.ca' }, { tree: "a'&or=1" }]) assert.equal((await run({ ...good, ...x })).mails.length, 0); });
await t('daily limits', async () => { for (const c of [{ same: 1 }, { email: 3 }, { ip: 8 }, { tree: 5 }]) { const { r, mails } = await run(good, { count: c }); assert.equal(r.status, 429); assert.equal(mails.length, 0); } });
await t('if the limit check fails, nothing is sent', async () => { const { r, mails } = await run(good, { dbFail: 1 }); assert.equal(r.status, 502); assert.equal(mails.length, 0); });
await t('a failed email does not use up their turn', async () => { const { r, calls } = await run(good, { mailFail: 1 }); assert.equal(r.status, 502); assert(calls.some((c) => c.m === 'DELETE')); });
await t('number: only the builder, logged in', async () => { for (const [auth, s] of [['', 401], ['Bearer other', 404]]) for (const action of ['peek', 'number']) { const { r, mails } = await run({ action, id: ID }, { auth }); assert.equal(r.status, s); assert.equal(mails.length, 0); assert(!JSON.stringify(r.body).includes('555')); } });
await t('number: builder looks, then sends it once', async () => {
  let x = await run({ action: 'peek', id: ID }, { auth: 'Bearer good' }); assert.equal(x.r.body.phone, '306-555-0123'); assert.equal(x.mails.length, 0);
  x = await run({ action: 'number', id: ID }, { auth: 'Bearer good' }); assert.deepEqual(x.mails[0].to, ['sam@example.com']); assert(x.mails[0].html.includes('306-555-0123')); assert(!JSON.stringify(x.mails[0]).includes('owner@secret.ca')); assert(x.calls.some((c) => c.m === 'PATCH' && c.b.number_sent_at));
  x = await run({ action: 'number', id: ID }, { auth: 'Bearer good', log: { id: ID, tree: 't1', from_name: 'S', from_email: 's@e.ca', number_sent_at: 'x' } }); assert.equal(x.mails.length, 0); });
await t('number: turned off since, or removed: not sent', async () => { for (const o of [{ off: 1 }, { phone: null }]) { const { r, mails } = await run({ action: 'number', id: ID }, { ...o, auth: 'Bearer good' }); assert.equal(r.status, 409); assert.equal(mails.length, 0); } });
console.log(n + ' checks passed');
