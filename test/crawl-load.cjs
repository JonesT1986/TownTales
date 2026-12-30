// Reading several memorial pages in a row must not ask for the same town, cemetery or surname twice,
// must never list a person under their own "Keep going", and must not remember failures.
const assert = require('assert');
const calls = []; let down = false, onTree = [];
const people = ['a', 'b', 'c'].map((k) => ({ id: 'p-' + k, town: 'testville-sk', name: k.toUpperCase() + ' Smith', cemetery_id: 'cem-1', status: 'published' }));
const json = (v, s = 200) => Promise.resolve(new Response(JSON.stringify(v), { status: s }));
global.fetch = (u) => {
  const p = decodeURIComponent(String(u).split('/rest/v1/')[1] || ''); calls.push(p);
  if (down) return json({ message: 'down' }, 500);
  if (p.startsWith('towns?')) return json([{ slug: 'testville-sk', name: 'Testville', prov: 'SK' }]);
  if (p.startsWith('cemeteries?')) return json([{ id: 'cem-1', town: 'testville-sk', name: 'Test Cemetery' }]);
  if (p.startsWith('memorials?id=eq.')) return json(people.filter((x) => p.includes('id=eq.' + x.id + '&')));
  if (p.startsWith('memorials?') && p.includes('town=eq.')) return json(people);
  if (p.startsWith('memorials?') && p.includes('town=neq.')) return json([{ id: 'z', town: 'other-sk', name: 'Z Smith' }]);
  if (p.startsWith('rpc/memorial_trees')) return json(onTree);
  return json([]);
};
const h = require('../api/remembrance');
const go = async (id) => { const res = { setHeader() {}, end(b) { this.b = b; } }; await h({ url: '/api/remembrance?slug=testville-sk&id=' + id, headers: {} }, res); return res; };
const n = (f) => calls.filter(f).length;
(async () => {
  down = true; try { await go('p-a'); } catch (e) { /* a failing database may throw */ } down = false; calls.length = 0;
  for (const x of people) {
    const r = await go(x.id); assert.equal(r.statusCode, 200, x.id);
    const keep = r.b.slice(r.b.indexOf('class="rm-keep"')); 
    assert(!keep.split('</div>')[0].includes(`/remembrance/${x.id}"`), 'lists themselves');
    for (const y of people) if (y !== x) assert(keep.includes(`/remembrance/${y.id}"`), 'missing relative');
    assert(keep.includes('/other-sk/remembrance/z'));
  }
  assert.equal(n((c) => c.startsWith('towns?')), 1); assert.equal(n((c) => c.startsWith('cemeteries?id')), 1);
  assert.equal(n((c) => c.includes('town=eq.') && c.includes('ilike')), 1); assert.equal(n((c) => c.includes('town=neq.')), 1);
  assert.equal(n((c) => c.startsWith('rpc/memorial_trees')), 1, 'an empty tree list is kept too');
  const now = Date.now; Date.now = () => now() + 6 * 60 * 1000; onTree = [{ memorial_id: 'p-a', slug: 'smiths', title: 'The <Smiths>', owner_name: 'Ann' }];
  const a = (await go('p-a')).b, b2 = (await go('p-b')).b; assert(a.includes('href="/#fam-smiths"><b>The &lt;Smiths&gt;</b></a>, built by Ann') && !b2.includes('#fam-smiths')); assert.equal(n((c) => c.startsWith('rpc/memorial_trees')), 2); Date.now = now;
  console.log('crawl load: all checks passed;', calls.length, 'database calls for 3 pages');
})().catch((e) => { console.error(e); process.exit(1); });
