// Renders every new page against fake database data (no network). Usage: node test/run-pages.js [outdir]
const fs = require('fs'), path = require('path');
const OUT = process.argv[2] || '/tmp/tt-out';
fs.mkdirSync(OUT, { recursive: true });
const { mockFetch } = require('./fixtures');
global.fetch = mockFetch;
if (!process.env.NO_HONOUR) process.env.HONOUR_PAYMENT_LINK = process.env.HONOUR_PAYMENT_LINK || 'https://buy.stripe.com/test_abc123'; if (!process.env.NO_HONOUR) process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'rk_test_abc';

function call(handler, reqUrl) {
  return new Promise((resolve) => {
    const headers = {}; let body = '';
    const res = { statusCode: 200, setHeader(k, v) { headers[k.toLowerCase()] = v; }, getHeader(k) { return headers[k.toLowerCase()]; }, removeHeader(k) { delete headers[k.toLowerCase()]; },
      end(c) { if (c != null) body += c; resolve({ status: res.statusCode, headers, body }); } };
    Promise.resolve(handler({ url: reqUrl, headers: {} }, res)).catch((e) => resolve({ status: 'THREW', body: e.stack }));
  });
}
(async () => {
  const sports = require('../api/sports'), rem = require('../api/remembrance'), prov = require('../api/province'), seo = require('../api/seo'), sitemap = require('../api/sitemap');
  const cases = [
    ['rem-index', rem, '/api/remembrance?slug=wapella-sk'],
    ['rem-search', rem, '/api/remembrance?slug=wapella-sk&q=smith&c=wap-cem-2'],
    ['rem-person', rem, '/api/remembrance?slug=wapella-sk&id=wap-0001'],
    ['rem-person-community', rem, '/api/remembrance?slug=wapella-sk&id=wap-0011'],
    ['rem-missing', rem, '/api/remembrance?slug=wapella-sk&id=nope'],
    ['rem-empty-town', rem, '/api/remembrance?slug=moose-jaw-sk'],
    ['rem-bad-town', rem, '/api/remembrance?slug=atlantis-sk'],
    ['hn-honoured', rem, '/api/remembrance?slug=wapella-sk&id=wap-0001'],
    ['hn-certificate', rem, '/api/remembrance?slug=wapella-sk&id=wap-0001&certificate=1'],
    ['mp-has-photo', rem, '/api/remembrance?slug=wapella-sk&id=wap-0003'],
    ['hn-offer', rem, '/api/remembrance?slug=wapella-sk&id=wap-0002'],
    ['hn-form', rem, '/api/remembrance?slug=wapella-sk&id=wap-0002&honour=1'],
    ['hn-form-pending', rem, '/api/remembrance?slug=wapella-sk&id=m-pend1&honour=1'],
    ['hn-form-done', rem, '/api/remembrance?slug=wapella-sk&id=wap-0001&honour=1'],
    ['hn-form-wrongtown', rem, '/api/remembrance?slug=moose-jaw-sk&id=wap-0002&honour=1'],
    ['hn-thanks', rem, '/api/remembrance?thanks=1'],
    ['books-index', require('../api/_book'), '/api/extra?kind=book&index=1'],
    ['book-sample', require('../api/_book'), '/api/extra?kind=book&slug=wapella-sk&sample=1'],
    ['book-sample-new', require('../api/_book'), '/api/extra?kind=book&slug=moosomin-sk&sample=1'],
    ['book-request', require('../api/_book'), '/api/extra?kind=book&slug=radville-sk'],
    ['book-goals-demo', require('../api/_book'), '/api/extra?kind=book&slug=radville-sk&demo=vote'],
    ['book-wanted', require('../api/_book'), '/api/extra?kind=book&slug=radville-sk&wanted=1'],
    ['book-request-few', require('../api/_book'), '/api/extra?kind=book&slug=moose-jaw-sk'],
    ['book-db-ready', require('../api/_book'), '/api/extra?kind=book&slug=whitewood-sk'],
    ['book-unsub-ok', require('../api/_book'), '/api/extra?kind=book&unsub=1&t=11111111-1111-1111-1111-111111111111'],
    ['book-unsub-bad', require('../api/_book'), '/api/extra?kind=book&unsub=1&t=00000000-0000-0000-0000-000000000000'],
    ['book-upload', require('../api/book-upload'), '/api/book-upload?town=wapella-sk'],
    ['sports-wapella', sports, '/api/sports?slug=wapella-sk'],
    ['sports-empty', sports, '/api/sports?slug=moose-jaw-sk'],
    ['sports-bad', sports, '/api/sports?slug=atlantis-sk'],
    ['prov-index', prov, '/api/province'],
    ['prov-sk', prov, '/api/province?name=saskatchewan'],
    ['prov-ns', prov, '/api/province?name=nova-scotia'],
    ['prov-code', prov, '/api/province?name=sk'],
    ['prov-bad', prov, '/api/province?name=atlantis'],
    ['seo-home', seo, '/api/seo?slug=_home'],
    ['seo-town', seo, '/api/seo?slug=wapella-sk'],
    ['seo-archive', seo, '/api/seo?slug=wapella-sk&sub=archive'],
    ['rm-index', require('../api/extra'), '/api/extra?kind=rm'],
    ['rm-martin', require('../api/extra'), '/api/extra?kind=rm&slug=martin-122-sk'],
    ['rm-empty', require('../api/extra'), '/api/extra?kind=rm&slug=moose-jaw-161-sk'],
    ['rm-hidden', require('../api/extra'), '/api/extra?kind=rm&slug=hidden-1-sk'],
    ['rm-bad', require('../api/extra'), '/api/extra?kind=rm&slug=atlantis'],
    ['sitemap-core', sitemap, '/api/sitemap?part=core'],
    ['donors', require('../api/extra'), '/api/extra?kind=donors'],
    ['community-books', require('../api/extra'), '/api/extra?kind=community'],
    ['sell-book', require('../api/extra'), '/api/extra?kind=community&sell=1'],
    ['sitemap', sitemap, '/api/sitemap'],
  ];
  for (const [name, h, u] of cases) {
    const r = await call(h, u);
    fs.writeFileSync(path.join(OUT, name + (name.startsWith('sitemap') ? '.xml' : '.html')), r.body);
    const t = (r.body.match(/<title>([^<]*)/) || [])[1] || '';
    console.log(String(r.status).padEnd(6), name.padEnd(22), (r.headers.location || t).slice(0, 110), r.body.length);
  }
})();
