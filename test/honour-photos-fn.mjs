// photos function, action "honour-photos": admin keeps up to 50 photos on an Honour Page. Run: node --experimental-strip-types test/honour-photos-fn.mjs
import assert from 'node:assert/strict';
let fn; globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'http://db', SUPABASE_SERVICE_ROLE_KEY: 'k', TOWNTALES_ADMIN_KEY: 'a' })[k] }, serve: (f) => (fn = f) };
const have = Array.from({ length: 50 }, (_, i) => ({ url: 'u' + i, caption: 'c' })); let saved = null;
globalThis.fetch = async (u, i = {}) => { if (i.method === 'PATCH') { saved = JSON.parse(i.body).photos; return new Response('', { status: 200 }); } return new Response(JSON.stringify([{ photos: have }])); };
await import('../supabase/functions/photos/index.ts');
const id = 'hp_' + 'a'.repeat(24), go = (b, key = 'a') => fn(new Request('http://x', { method: 'POST', headers: { 'x-admin-key': key }, body: JSON.stringify(b) }));
assert.equal((await go({ action: 'honour-photos', id, photos: have })).status, 200); assert.equal(saved.length, 50);
await go({ action: 'honour-photos', id, photos: [{ url: 'u3', caption: ' Farm ' }, { url: 'https://evil/x.jpg' }] }); assert.deepEqual(saved, [{ url: 'u3', caption: 'Farm' }]);
saved = null; assert.equal((await go({ action: 'honour-photos', id, photos: have }, 'wrong')).status, 401); assert.equal((await go({ action: 'honour-photos', id: 'x', photos: [] })).status, 400); assert.equal(saved, null);
console.log('honour photos function: all checks passed');
