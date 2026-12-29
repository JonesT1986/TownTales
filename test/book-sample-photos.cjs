// The sample book shows a visitor's photo only when it is approved for printing. Run: node test/book-sample-photos.cjs
const assert = require('assert'); const { mockFetch } = require('./fixtures');
let broken = false;
global.fetch = (u, o) => broken && /book_ok/.test(String(u)) ? Promise.resolve(new Response('{"message":"no"}', { status: 400 })) : mockFetch(u, o);
const get = () => new Promise((ok, no) => { const res = { statusCode: 200, setHeader() {}, getHeader() {}, removeHeader() {}, end(b) { ok(String(b)); } }; Promise.resolve(require('../api/_book')({ url: '/api/extra?kind=book&slug=radville-sk&sample=1', headers: {} }, res)).catch(no); });
(async () => {
  let h = await get(); assert(!h.includes('not-approved.jpg'), 'unapproved photo left out'); assert(h.includes('/approved.jpg'), 'approved photo shown');
  broken = true; h = await get(); assert(h.includes('sp-page') && !h.includes('not-approved.jpg') && !h.includes('/approved.jpg'), 'if approval cannot be read, no visitor photo is shown');
  console.log('book sample photos: all checks pass');
})().catch((e) => { console.error(e); process.exit(1); });
