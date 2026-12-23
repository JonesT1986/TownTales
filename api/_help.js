// /help ("How do I…?") and /review/<token> (private book review copy). Served through api/extra.js.
const { SITE, KEY, esc, page, send } = require('./_shell');

const CSS = `<style>.hp-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}
.hp-b{display:block;border:2px solid var(--rule);border-radius:6px;padding:18px;text-decoration:none;color:inherit;background:#fff8}
.hp-b b{display:block;font-size:1.2rem;margin-bottom:4px}.hp-b span{font-size:1rem;opacity:.85}</style>`;

const HOW = [
  ['/#upload', 'Share a photo or story', 'Pick your town, add it, press send. No account needed.'],
  ['/share-a-book', 'Send a town history book', 'Photograph the pages with your phone.'],
  ['/#towns', 'Get my town\'s book', 'Find your town, open Book, then join the waiting list.'],
  ['/#fam-new', 'Build my family tree', 'Start with yourself, then your parents. Free.'],
  ['/#towns', 'Remember someone who has died', 'Find their town, then Cemetery & Remembrance. Add a photo or a life story there.'],
  ['/#corrections', 'Fix a mistake or remove something', 'Or tap "Something wrong?" beside it.'],
  ['/#addtown', 'Add my town', 'If you can\'t find it in the list.'],
  ['/#status-', 'Check on something I sent', 'Use the code you were given.'],
  ['/sell-your-book', 'Sell my own history book', 'List a book you wrote.'],
  ['/#donate', 'Help pay for it', 'One time or monthly.'],
];

function help(res) {
  const main = `${CSS}<section class="wrap stack" style="padding-top:22px"><p class="eyebrow">Help</p><h1>How do I…?</h1>
<div class="hp-grid">${HOW.map(([href, h, p]) => `<a class="hp-b" href="${href}"><b>${esc(h)}</b><span>${esc(p)}</span></a>`).join('')}</div>
<p>Still stuck? Email <a href="mailto:towntalesinfo@gmail.com">towntalesinfo@gmail.com</a> and a real person will answer.</p></section>`;
  send(res, 200, page({ title: 'How do I…? | TownTales', desc: 'Share a photo, send a history book, request your town\'s book or fix a mistake on TownTales.', canonical: `${SITE}/help`, main }), 'public, s-maxage=3600, stale-while-revalidate=86400');
}

function review(res, token) {
  const main = `<section class="wrap stack" style="padding-top:22px;max-width:760px" id="rv" data-token="${esc(token)}" data-key="${esc(KEY)}">
<p class="eyebrow">Private review copy</p><h1 id="rv-title">One moment…</h1>
<div id="rv-body" hidden>
<p id="rv-hello"></p>
<p><button class="btn" type="button" id="rv-open">Open the book (PDF)</button> <span class="hint" id="rv-wait" role="status"></span></p>
<p>Check names, dates and anything about your family. Please don't share this copy.</p>
<h2>Is it right?</h2>
<p><button class="btn" type="button" id="rv-good">Looks good</button></p>
<form class="formbox" id="rv-form" novalidate>
<div class="field"><label for="rv-page">Page number</label><input type="text" id="rv-page" name="page" inputmode="numeric" maxlength="20"></div>
<div class="field"><label for="rv-note">What's wrong, and what should it say?</label><textarea id="rv-note" name="note" maxlength="2000"></textarea></div>
<p class="err" id="rv-err" role="alert"></p>
<button class="btn alt" type="submit">Report a mistake</button>
</form>
<p id="rv-msg" role="status"></p>
</div></section>
<script src="/towntales-review.js?v=1" defer></script>`;
  res.setHeader('Referrer-Policy', 'no-referrer');
  send(res, 200, page({ title: 'Review copy | TownTales', desc: 'A private review copy of a TownTales book.', main, noindex: true }), 'no-store');
}

module.exports = (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.searchParams.get('kind') === 'review') return review(res, String(u.searchParams.get('token') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80));
  return help(res);
};
