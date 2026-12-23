// Under 64 pages the book page puts waiting first and folds the early order away; at 64 it sells normally. Run: node test/book-waiting-first.cjs
const assert = require('assert');
const { progressSection } = require('../api/_goals.js');
const mk = (have) => ({ town: 'x-sk', name: 'X', photos: 1, chaptersDone: 5, chapters: [], mainStreet: null, addons: {}, levels: [{ key: 'book', label: 'Book', pages: 64, chapters: 5, photos: 20, have, met: have >= 64 }] });
const eds = [{ key: 'digital', name: 'Digital', price: '$19.99', url: 'x' }];
let h = progressSection(mk(34), eds);
assert(/<details[^>]*id="accept"/.test(h) && !/<details[^>]*open/.test(h), 'early order is folded');
assert(/id="gl-acc"/.test(h) && /about <b>34 pages/.test(h), 'early order still works and still warns');
assert(h.split('<details').length === h.split('</details>').length && h.split('<div').length === h.split('</div>').length, 'tags balance');
assert(/#door-x-sk/.test(h) && !/\/#upload/.test(h), 'add links keep the town');
h = progressSection(mk(64), eds);
assert(/<div[^>]*id="accept"/.test(h) && !/<details/.test(h) && /Buy the X book now/.test(h) && h.split('<div').length === h.split('</div>').length, 'full book sells normally');
console.log('book page, waiting first: all checks passed');
