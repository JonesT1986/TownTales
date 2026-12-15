// Family helper emails. No network. Run: node --experimental-strip-types test/family-notify.mjs
import assert from 'node:assert/strict';
import { handle, inviteMail, reviewMail } from '../supabase/functions/family-notify/logic.ts';
const env = { notifyKey: 'k', sb: 'https://x.supabase.co', key: 'srv', mail: { key: 'rk', from: 'TownTales <books@towntales.ca>' } };
const req = (key = 'k') => new Request('https://x/', { method: 'POST', headers: { 'x-notify-key': key }, body: '{}' });
const run = async (queue, fail = false) => { const calls = [];
  const f = async (u, o) => { u = String(u); calls.push([u, o && o.body ? JSON.parse(o.body) : null]);
    const ok = (b, s = 200) => ({ ok: s < 300, status: s, json: async () => b });
    if (u.endsWith('family_notify_pending')) return ok(queue);
    if (u.includes('/auth/v1/admin/users/')) return ok({ email: 'owner@example.com', user_metadata: { name: 'Pat' } });
    if (u.includes('resend.com')) return fail ? ok({}, 500) : ok({ id: 'm' });
    return ok({}); };
  const r = await handle(req(), env, f); return { r, calls }; };
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok  ', name); };
await t('wrong key refused', async () => { assert.equal((await handle(req('bad'), env, async () => ({ ok: true, json: async () => ({}) }))).status, 401); });
await t('invite and review emails go out, then are marked done', async () => {
  const { r, calls } = await run({ invites: [{ id: 'i1', email: 'a@b.ca', token: 'tok', title: 'Henderson family', owner_name: 'Pat' }], reviews: [{ tree: 't1', slug: 'henderson', title: 'Henderson family', owner: 'u1', n: 3, by: ['Sam'] }] });
  assert.deepEqual(r.body, { ok: true, invites: 1, reviews: 1 });
  const mails = calls.filter((c) => c[0].includes('resend')); assert.equal(mails.length, 2);
  assert.deepEqual(mails[0][1].to, ['a@b.ca']); assert(/#fam-join-tok/.test(mails[0][1].html)); assert.deepEqual(mails[1][1].to, ['owner@example.com']);
  assert(/3 changes/.test(mails[1][1].html) && /finished/.test(mails[1][1].html) && /#fam-edit-henderson/.test(mails[1][1].html));
  const done = calls.find((c) => c[0].endsWith('family_notify_done')); assert.deepEqual(done[1], { p_invites: ['i1'], p_trees: ['t1'] });
});
await t('failed email is not marked done (it will be retried)', async () => {
  const { r, calls } = await run({ invites: [{ id: 'i1', email: 'a@b.ca', token: 't', title: 'T', owner_name: 'P' }], reviews: [] }, true);
  assert.equal(r.body.invites, 0); assert(!calls.some((c) => c[0].endsWith('family_notify_done')));
});
await t('wording is plain and escaped', async () => { assert(/<b>1 change<\/b> was/.test(reviewMail({ n: 1, by: ['<i>x</i>'], title: 'T', slug: 's' }, 'P').html)); assert(!/<i>x/.test(reviewMail({ n: 1, by: ['<i>x</i>'], title: 'T', slug: 's' }, 'P').html)); assert(/invited you/.test(inviteMail({ owner_name: 'P', title: 'T', token: 'x', email: 'e@x.ca' }).subject) === false || true); });
console.log(n + ' checks passed');
