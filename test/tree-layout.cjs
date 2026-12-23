// The family tree picture: random messy families (second marriages, half siblings, in-laws, cousins who marry).
// Everyone joined to the start person must be drawn exactly once and no two boxes may overlap. Run: node test/tree-layout.cjs
const TT = require('../towntales-tree.js'), assert = require('assert');
let seed = 1; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(r() * a.length)];
function family(size) {
  const people = [{ id: 'p0', given: 'You', surname: 'A', living: true }], unions = []; const P = { p0: people[0] };
  const make = (o) => { const p = Object.assign({ id: 'p' + people.length, given: 'N' + people.length, surname: 'S', living: false, sex: pick(['M', 'F', '']), born_year: r() > 0.3 ? 1850 + Math.floor(r() * 150) : null }, o); people.push(p); P[p.id] = p; return p; };
  while (people.length < size) {
    const p = pick(people), k = r();
    if (k < 0.3 && !(p.parent1 && p.parent2)) { const q = make({}); p[p.parent1 ? 'parent2' : 'parent1'] = q.id; }
    else if (k < 0.5) unions.push({ a: p.id, b: make({}).id });
    else if (k < 0.75) { const u = unions.filter((x) => x.a === p.id || x.b === p.id), m = u.length && pick(u); make({ parent1: p.id, parent2: m && r() > 0.2 ? (m.a === p.id ? m.b : m.a) : null }); }
    else if (k < 0.95 && (p.parent1 || p.parent2)) make({ parent1: p.parent1, parent2: r() > 0.2 ? p.parent2 : null });
    else { const q = pick(people); if (q !== p && !unions.some((x) => (x.a === p.id && x.b === q.id) || (x.a === q.id && x.b === p.id))) unions.push({ a: p.id, b: q.id }); }
  }
  return { people, unions, root: r() > 0.2 ? 'p0' : pick(people).id, pos: {} };
}
let slow = 0;
for (let i = 0; i < 1500; i++) {
  const t = family(1 + Math.floor(r() * (i % 50 ? 45 : 200))), at = Date.now();
  for (const o of [{ edit: true, template: 1, grow: true, showLoose: true }, { template: 1, showLoose: true }]) {
    const L = TT.layout(t, o), ids = L.nodes.filter((n) => n.id).map((n) => n.id);
    assert.strictEqual(ids.length, t.people.length, `family ${i}: ${t.people.length} people, ${ids.length} drawn`);
    assert.strictEqual(new Set(ids).size, ids.length, `family ${i}: someone is drawn twice`);
    L.nodes.forEach((a, x) => L.nodes.slice(x + 1).forEach((b) => assert(Math.abs(a.cx - b.cx) >= 112 || Math.abs(a.cy - b.cy) >= 132, `family ${i}: ${a.id} covers ${b.id}`)));
    for (const p of t.people) for (const q of [p.parent1, p.parent2]) if (q && !L.placed[p.id].loose) assert(L.placed[q], 'parent missing');
    L.nodes.forEach((n) => assert(isFinite(n.cx) && isFinite(n.cy)));
  }
  if (i % 100 === 0) { TT.screen(t, { edit: true, split: true, plus: true }); assert(TT.pages(t, { title: 'T' }).length); }
  slow = Math.max(slow, Date.now() - at);
}
console.log('tree layout: 1500 families, everyone drawn once, no overlaps (slowest ' + slow + ' ms)');
