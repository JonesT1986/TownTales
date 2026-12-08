// /community-books — local history books sold by their own authors. /sell-your-book — the listing form and terms.
const { SITE, PROV, esc, q, page, send, payNote } = require('./_shell');

const EMAIL = 'towntalesinfo@gmail.com';
const SCRIPT = '<script src="/towntales-community.js?v=2" defer></script>';

function card(b, town) {
  const price = '$' + (b.price_cents / 100).toFixed(2);
  const order = b.buy_url
    ? `<a class="btn" href="${esc(b.buy_url)}" rel="noopener">Buy · ${price}</a>`
    : `<a class="btn" href="mailto:${EMAIL}?subject=${encodeURIComponent('Order: ' + b.title)}">Order by email · ${price}</a>`;
  return `<div class="formbox stack" style="gap:8px">
${b.cover_url ? `<img src="${esc(b.cover_url)}" alt="Cover of ${esc(b.title)}" loading="lazy" style="max-width:100%;height:260px;object-fit:contain">` : ''}
<h3>${esc(b.title)}</h3>
<p class="small">By ${esc(b.author_name)}${b.published_year ? ' · ' + esc(b.published_year) : ''}${town ? ` · <a href="/${esc(town.slug)}">${esc(town.name)}, ${esc(PROV[town.prov] || town.prov)}</a>` : ''}</p>
<p style="white-space:pre-line">${esc(b.description)}</p>
<div class="btns">${order}</div>${/^https:\/\/(buy|checkout)\.stripe\.com\//.test(b.buy_url || '') ? payNote('') : ''}</div>`;
}

async function shop(req, res) {
  let books = [], towns = {};
  try {
    books = await q('community_books?select=id,town,title,author_name,description,published_year,price_cents,cover_url,buy_url&status=eq.published&order=created_at.desc,id', { all: true });
    const slugs = [...new Set(books.map((b) => b.town).filter(Boolean))];
    for (let i = 0; i < slugs.length; i += 100) {
      const list = slugs.slice(i, i + 100).map((s) => '"' + encodeURIComponent(s) + '"').join(',');
      for (const t of await q('towns?select=slug,name,prov&hidden=eq.false&slug=in.(' + list + ')')) towns[t.slug] = t;
    }
  } catch (e) {
    console.error('community books failed', e && e.message);
    res.statusCode = 503; res.setHeader('Retry-After', '60');
    return res.end('This page is having trouble loading. Please try again in a minute.');
  }
  const main = `<section class="wrap stack" style="padding-top:28px">
<p class="crumbs"><a href="/">TownTales</a> › Community books</p>
<p class="eyebrow">Community books</p>
<h1>History books by local people</h1>
<p class="lede">Books written and gathered by families, committees and museums. Each one is sold on behalf of its author.</p>
<div class="btns"><a class="btn" href="/sell-your-book">Sell your history book</a><a class="btn alt" href="/books">TownTales town books</a></div>
${books.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:20px">${books.map((b) => card(b, towns[b.town])).join('')}</div>`
    : '<div class="notice info"><p>The first community books will be listed here. Have one? We would love to carry it.</p></div>'}
</section>`;
  send(res, 200, page({ title: 'Local History Books by Community Authors | TownTales', desc: 'Town, family, church and school history books sold by the people who made them.', canonical: SITE + '/community-books', main, navKey: '' }), 'public, s-maxage=300, stale-while-revalidate=3600');
}

async function sell(req, res) {
  let towns = [];
  try { towns = await q('towns?hidden=eq.false&select=slug,name,prov&order=name,slug', { all: true }); } catch (e) { /* town is optional */ }
  const opts = towns.map((t) => `<option value="${esc(t.name + ', ' + (PROV[t.prov] || t.prov))}" data-slug="${esc(t.slug)}"></option>`).join('');
  const field = (id, label, input, hint) => `<div class="field"><label for="cb-${id}">${label}</label>${input}${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
  const main = `<section class="wrap stack" style="padding-top:28px">
<p class="crumbs"><a href="/">TownTales</a> › <a href="/community-books">Community books</a> › Sell your book</p>
<p class="eyebrow">For authors, families and committees</p>
<h1>Sell your history book on TownTales</h1>
<p class="lede">Have a local history book sitting in boxes? List it here. There is no cost to list it.</p>
<h2>How it works</h2>
<ol class="pn-steps">
<li><b>Fill in the form below.</b> It takes a few minutes.</li>
<li><b>We check it</b> and email you before it goes on the site.</li>
<li><b>It appears</b> on the Community Books page and on your town's page.</li>
<li><b>When one sells,</b> we email you the buyer's address and you mail the book.</li>
<li><b>We pay you</b> monthly by e-transfer: your price less 20%.</li>
</ol>
<h2 id="terms">Terms</h2>
<ul>
<li>You wrote the book or have permission from whoever holds the rights to sell it, including its pictures.</li>
<li>It is about town, rural, family, church, school or community history.</li>
<li>Your price includes shipping anywhere in Canada.</li>
<li>TownTales keeps 20% of each sale. This covers card fees. Nothing is charged if nothing sells.</li>
<li>You mail each order within 14 days, and replace or refund a copy that is damaged, wrong or never arrives.</li>
<li>Sales are paid out once a month by e-transfer. Refunded orders are not paid out.</li>
<li>You keep all rights to your book. You can ask us to remove it at any time, and we may remove any listing. Orders already paid must still be filled.</li>
<li>You are responsible for your own taxes.</li>
</ul>
<form class="formbox stack" data-tt-sellbook novalidate>
${field('title', 'Book title', '<input type="text" id="cb-title" name="title" maxlength="200">')}
${field('author', 'Author or group', '<input type="text" id="cb-author" name="author" maxlength="120">')}
${field('town', 'Town it is about <span class="hint">(optional)</span>', `<input type="text" id="cb-town" name="town" list="cb-towns" autocomplete="off"><datalist id="cb-towns">${opts}</datalist>`, 'Start typing and pick your town.')}
${field('desc', 'What is in the book?', '<textarea id="cb-desc" name="description" rows="5" maxlength="2000"></textarea>')}
<div class="grid2">${field('year', 'Year printed <span class="hint">(optional)</span>', '<input type="text" id="cb-year" name="year" maxlength="40">')}
${field('price', 'Price in dollars, shipping included', '<input type="text" id="cb-price" name="price" inputmode="decimal" placeholder="e.g. 45">')}</div>
${field('cover', 'Photo of the front cover <span class="hint">(optional)</span>', '<input type="file" id="cb-cover" name="cover" accept="image/*">', 'A clear phone photo is fine.')}
<div class="grid2">${field('email', 'Your email', '<input type="email" id="cb-email" name="email" autocomplete="email">', 'Never shown on the site.')}
${field('phone', 'Phone <span class="hint">(optional)</span>', '<input type="tel" id="cb-phone" name="phone" autocomplete="tel">')}</div>
<fieldset class="stack" style="border:0;padding:0;margin:0;gap:8px"><legend class="lbl">May you sell this book?</legend>
<label class="hn-check"><input type="radio" name="rights" value="author"> I or our group made it and hold the rights</label>
<label class="hn-check"><input type="radio" name="rights" value="permission"> I have permission from the rights holder</label></fieldset>
<label class="hn-check"><input type="checkbox" name="terms"> I agree to the terms above</label>
<p class="err" data-err role="alert"></p>
<button class="btn" type="submit">Send my book listing</button>
</form>
<div data-done></div>
<p class="small">Stuck? Email <a href="mailto:${EMAIL}?subject=${encodeURIComponent('Selling my book')}">${EMAIL}</a>.</p>
</section>
${SCRIPT}`;
  send(res, 200, page({ title: 'Sell Your Local History Book | TownTales', desc: 'List your town, family or community history book for sale on TownTales. Free to list.', canonical: SITE + '/sell-your-book', main, navKey: '' }), 'public, s-maxage=600, stale-while-revalidate=86400');
}

module.exports = (req, res) => (new URL(req.url, 'http://localhost').searchParams.get('sell') ? sell : shop)(req, res);
