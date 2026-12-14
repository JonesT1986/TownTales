// The box at the top of a town page has a Buy button that goes to the order form. Run: NODE_PATH=/tmp/jd/node_modules node test/town-buy-box.cjs
const { JSDOM } = require('jsdom'), fs = require('fs'), assert = require('assert');
const src = fs.readFileSync(__dirname + '/../towntales-extra.js', 'utf8');
async function page(bookRows, votingOpen) {
  const dom = new JSDOM('<body><div id="view"><h1>Langbank, SK</h1><section id="history"></section></div></body>', { url: 'https://www.towntales.ca/langbank-sk', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.fetch = (url) => { url = String(url); const ok = (b) => Promise.resolve({ ok: true, json: () => Promise.resolve(b) });
    if (url.includes('/rpc/book_progress')) return ok({ name: 'Langbank', photos: 2, mainStreet: null, yes: 0, votingOpen, levels: [{ key: 'book', label: 'Book', met: false, have: 17, pages: 64, photos: 20, chapters: 5 }] });
    if (url.includes('/town_books')) return ok(bookRows);
    return ok([]); };
  w.eval(src); await new Promise((r) => setTimeout(r, 60));
  return w.document;
}
(async () => {
  let d = await page([], false);
  let b = d.querySelector('#tt-goal #tt-buy'); assert(b, 'Buy button is in the top box');
  assert.equal(b.getAttribute('href'), '/langbank-sk/book#accept'); assert.equal(b.textContent, 'Buy the book now');
  const top = d.querySelector('#view'); assert(d.querySelector('#tt-goal').compareDocumentPosition(d.querySelector('#history')) & 4, 'box sits above the page content');
  assert(!d.querySelector('#tt-goal').hidden, 'box is shown');
  assert(/See what's needed/.test(d.querySelector('#tt-goal').textContent), 'old links still there');
  d = await page([], true); assert(/Vote to print/.test(d.querySelector('#tt-goal').textContent) && d.querySelector('#tt-buy'), 'works when voting is open too');
  d = await page([{ slug: 'langbank-sk' }], false); b = d.querySelector('#tt-buy');
  assert.equal(b.getAttribute('href'), '/langbank-sk/book#order'); assert.equal(b.textContent, 'Buy the book');
  console.log('town page buy box: all checks passed'); process.exit(0);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
