// An old link to a merged cemetery record goes to the family's page; an unknown one is still "not found".
const { mockFetch } = require('./fixtures'), assert = require('assert');
global.fetch = (u, o) => /memorial_merged_to/.test(u) ? Promise.resolve(new Response(JSON.stringify(/p_id=old/.test(u) ? ['m-keep'] : []), { status: 200 })) : mockFetch(u, o);
const h = require('../api/remembrance');
const go = async (id) => { const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, end(b) { this.b = b; } }; await h({ url: '/api/remembrance?slug=wapella-sk&id=' + id, headers: {} }, res); return res; };
(async () => {
  const a = await go('old'); assert.equal(a.statusCode, 301); assert.equal(a.h.Location, '/wapella-sk/remembrance/m-keep');
  assert.equal((await go('nobody')).statusCode, 404); assert.equal((await go('wap-0001')).statusCode, 200); console.log('merged redirect: all checks passed');
})();
