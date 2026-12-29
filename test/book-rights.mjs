// Runs the real admin-hub code with a fake database: whose a photo is. Run: node --experimental-strip-types test/book-rights.mjs
import fs from 'node:fs'; import assert from 'node:assert/strict';
fs.writeFileSync('/tmp/hub-rights.mts', fs.readFileSync(new URL('../supabase/functions/admin-hub/index.ts', import.meta.url), 'utf8').replace(/^import .*pdf-lib.*$/m, 'const PDFDocument={},StandardFonts={},degrees=0,rgb=0;'));
let handler; const calls = [], id = '11111111-1111-1111-1111-111111111111', row = { id, town: 'midale-sk', title: 'Main Street 1908', owner_rights: null, book_ok: false, towns: { name: 'Midale' } };
globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'http://db', SUPABASE_SERVICE_ROLE_KEY: 'svc', TOWNTALES_ADMIN_KEY: 'adm' })[k] }, serve: (h) => { handler = h; } };
globalThis.fetch = async (url, init = {}) => {
  const u = decodeURIComponent(String(url)); calls.push([init.method || 'GET', u]);
  if (!u.includes('origin=eq.community')) return new Response('?', { status: 404 });
  if (u.includes('id=eq.') && !u.includes(id)) return new Response('[]');
  if (init.method === 'PATCH') Object.assign(row, JSON.parse(init.body));
  return new Response(JSON.stringify([row]));
};
await import('/tmp/hub-rights.mts');
const call = async (body, key = 'adm') => { const r = await handler(new Request('http://x', { method: 'POST', headers: { 'x-admin-key': key }, body: JSON.stringify(body) })); return [r.status, await r.json()]; };
assert.equal((await call({ action: 'book-rights' }, 'no'))[0], 401); assert.equal((await call({ action: 'book-rights-set', id, ok: true }, 'no'))[0], 401); assert.equal(row.book_ok, false);
assert.equal((await call({ action: 'book-rights' }))[1].items[0].town_name, 'Midale');
assert.equal((await call({ action: 'book-rights-set', id, ok: true }))[0], 200); assert.deepEqual([row.owner_rights, row.book_ok], ['permission', true]);
await call({ action: 'book-rights-set', id, ok: false }); assert.deepEqual([row.owner_rights, row.book_ok], ['permission', false]);
row.owner_rights = 'own'; await call({ action: 'book-rights-set', id, ok: true }); assert.equal(row.owner_rights, 'own');
assert.equal((await call({ action: 'book-rights-set', id: 'x', ok: true }))[0], 400); assert.equal((await call({ action: 'book-rights-set', id, ok: 'yes' }))[0], 400);
assert.equal((await call({ action: 'book-rights-set', id: id.replace(/1/g, '9'), ok: true }))[0], 404);
console.log('book rights: all checks pass');
