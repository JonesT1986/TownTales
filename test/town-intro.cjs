// The page search engines read must carry the town's own introduction, safely escaped, once, and never on the archive page.
const assert = require('assert');
let intro = 'Testville began in 1905 & grew. It "costs" $& to <b>visit</b>.';
const json = (v) => Promise.resolve(new Response(JSON.stringify(v), { status: 200 }));
global.fetch = (u) => {
  const p = decodeURIComponent(String(u).split('/rest/v1/')[1] || '');
  if (p.startsWith('towns?slug=eq.') && p.includes('rms!')) return json([{ intro, rm: { slug: 'rm-1-sk', name: 'Test', number: 1, prov: 'SK' } }]);
  if (p.startsWith('towns?')) return json([{ slug: 'testville-sk', name: 'Testville', prov: 'SK', est: '1905' }]);
  if (p.startsWith('timeline?')) return json([{ year: 1905, label: '1905', title: 'Testville is founded', body: 'It began.', tier: 'documented' }]);
  return json([]);
};
const h = require('../api/seo');
const go = (sub) => new Promise((ok, no) => { const res = { statusCode: 200, setHeader() {}, getHeader() {}, end(b) { ok(String(b)); } }; Promise.resolve(h({ url: '/api/seo?slug=testville-sk' + sub, headers: {} }, res)).catch(no); });
const want = 'Testville began in 1905 &amp; grew. It &quot;costs&quot; $&amp; to &lt;b&gt;visit&lt;/b&gt;.';
(async () => {
  const a = await go('');
  assert(a.includes('id="ssr-town"'), 'no server text at all');
  assert.equal(a.split('<p>' + want + '</p>').length - 1, 1, 'introduction missing or repeated');
  assert(a.includes('/rm/rm-1-sk'), 'RM link lost');
  assert(!(await go('&sub=archive')).includes('Testville began in 1905'), 'introduction on the archive page');
  intro = ''; const c = await go(''); assert(c.includes('id="ssr-town"') && !c.includes('<p></p>'), 'empty introduction leaves a gap');
  console.log('town intro: all checks pass');
})().catch((e) => { console.error(e); process.exit(1); });
