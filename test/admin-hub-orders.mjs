// Runs the real admin-hub code with a fake database to check the orders actions. Run: node --experimental-strip-types test/admin-hub-orders.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict';
let src = fs.readFileSync(new URL('../supabase/functions/admin-hub/index.ts', import.meta.url), 'utf8')
  .replace(/^import .*pdf-lib.*$/m, 'const PDFDocument={},StandardFonts={},degrees=0,rgb=0;');
fs.writeFileSync('/tmp/hub-under-test.mts', src);
let handler; const calls = [];
globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'http://db', SUPABASE_SERVICE_ROLE_KEY: 'svc', TOWNTALES_ADMIN_KEY: 'adm' })[k] }, serve: (h) => { handler = h; } };
const rows = [
  { id: '11111111-1111-1111-1111-111111111111', town: 'wapella-sk', edition: 'paperback', addons: { tree: '22222222-2222-2222-2222-222222222222' }, done_at: null, note: null },
  { id: '33333333-3333-3333-3333-333333333333', town: 'x', edition: 'digital', addons: null, done_at: '2026-12-01T00:00:00Z', note: null },
];
globalThis.fetch = async (url, init = {}) => {
  const u = decodeURIComponent(String(url)); calls.push({ u, m: init.method || 'GET', body: init.body });
  const ok = (j, h = {}) => new Response(JSON.stringify(j), { status: 200, headers: h });
  if (u.includes('book_orders?select=*') && u.includes('done_at=is.null')) return ok(rows.filter((r) => !r.done_at));
  if (u.includes('book_orders?select=*') && u.includes('done_at=not.is.null')) return ok(rows.filter((r) => r.done_at));
  if (u.includes('family_trees?')) return ok([{ id: '22222222-2222-2222-2222-222222222222', title: 'The Nixon Tree' }]);
  if (u.includes('book_orders?id=eq.') && init.method === 'PATCH') { const id = u.split('eq.')[1]; const r = rows.find((x) => x.id === id); if (!r) return ok([]); Object.assign(r, JSON.parse(init.body)); return ok([r]); }
  if (init.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-range': '0-0/' + (u.includes('book_orders') ? rows.filter((r) => !r.done_at).length : 0) } });
  return new Response('?', { status: 404 });
};
await import('/tmp/hub-under-test.mts');
const call = async (body, key = 'adm') => { const r = await handler(new Request('http://x', { method: 'POST', headers: { 'x-admin-key': key }, body: JSON.stringify(body) })); return { s: r.status, j: await r.json() }; };
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok  ', name); };
await t('orders needs the admin key', async () => { assert.equal((await call({ action: 'orders' }, 'wrong')).s, 401); assert.equal((await call({ action: 'order-done', id: rows[0].id, done: true }, '')).s, 401); });
await t('orders lists open first, then done, and names the family tree', async () => {
  const r = await call({ action: 'orders' }); assert.equal(r.s, 200); assert.equal(r.j.orders.length, 2); assert.equal(r.j.orders[0].id, rows[0].id); assert.equal(r.j.orders[0].addons.tree_title, 'The Nixon Tree'); assert.equal(r.j.orders[1].addons, null);
});
await t('mark done, add note, move back', async () => {
  let r = await call({ action: 'order-done', id: rows[0].id, done: true }); assert.equal(r.s, 200); assert.ok(r.j.order.done_at);
  r = await call({ action: 'order-done', id: rows[0].id, note: 'mailed' }); assert.equal(r.j.order.note, 'mailed'); assert.ok(r.j.order.done_at, 'note change keeps it done');
  r = await call({ action: 'order-done', id: rows[0].id, done: false }); assert.equal(r.j.order.done_at, null);
});
await t('bad ids, empty change and unknown order are refused', async () => {
  assert.equal((await call({ action: 'order-done', id: 'nope', done: true })).s, 400);
  assert.equal((await call({ action: 'order-done', id: rows[0].id })).s, 400);
  assert.equal((await call({ action: 'order-done', id: '99999999-9999-9999-9999-999999999999', done: true })).s, 404);
});
await t('an injected tree id cannot reach the query', async () => {
  rows[0].addons = { tree: '1),title.neq.(x' }; calls.length = 0; await call({ action: 'orders' });
  assert.ok(!calls.some((c) => c.u.includes('family_trees')), 'bad id skipped'); rows[0].addons = { tree: '22222222-2222-2222-2222-222222222222' };
});
await t('Today shows an orders row that opens the Orders tab', async () => {
  const r = await call({ action: 'today' }); const row = r.j.rows.find((x) => x.key === 'orders'); assert.ok(row); assert.equal(row.tab, 'orders'); assert.equal(row.n, 1);
});
console.log(`\n${n} tests passed`);
