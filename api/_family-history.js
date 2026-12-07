// Family histories (routed through api/extra.js?kind=history to stay under 12 functions).
//   /family-history                    → how it works, send a family's history, families already added
//   /<town>/family-history             → the same, for one town
//   /<town>/family-history/<surname>   → one family's story, with "add to or correct it"
// Entries are rows in `items` with a family name; nothing shows until published in #admin.
// The form itself runs in towntales-family-history.js.
const { SITE, PROV, PROV_SLUG, ASSET_V, esc, q, page, send, notFound } = require('./_shell');

// "The Smith Family " and "smith" are the same family.
const cleanName = (v) => String(v || '').replace(/\s+/g, ' ').trim().replace(/^the /i, '').replace(/ family$/i, '').trim().slice(0, 60);
const likeExact = (v) => encodeURIComponent(v.replace(/[\\%_]/g, '\\$&').replace(/\*/g, ''));
const famUrl = (slug, fam) => `/${slug}/family-history/${encodeURIComponent(fam)}`;

function form(town, fam) {
  const known = town && fam;
  return `<section class="wrap stack" id="send" style="padding-top:28px">
<h2>${known ? `Add to or correct the ${esc(fam)} family story` : 'Send your family\'s history'}</h2>
<form class="formbox" data-tt-famhistory novalidate>
<div class="field"><label for="fh-town-q">1. Which town?</label>
<input type="hidden" name="town" value="${esc(town ? town.slug : '')}">
<p class="fh-chosen"${town ? '' : ' hidden'}><b>${town ? esc(`${town.name}, ${town.prov}`) : ''}</b> <button type="button" class="btn alt sm" data-fh-change>Change town</button></p>
<div class="fh-find"${town ? ' hidden' : ''}><input type="search" id="fh-town-q" autocomplete="off" autocapitalize="words" placeholder="Type your town's name"><ul class="fh-list" hidden></ul>
<span class="hint">Type a few letters, then tap your town. Not there? <a href="/#addtown">Add your town</a> first.</span></div></div>
<div class="field"><label for="fh-family">2. Family name</label><input type="text" id="fh-family" name="family" maxlength="60" value="${esc(fam || '')}" placeholder="e.g. Kowalski"></div>
<div class="field"><span class="lbl" style="font-weight:700">3. Photos of the pages <span class="hint">(if it's in a book)</span></span>
<input type="file" id="fh-camera" accept="image/*" capture="environment" hidden>
<input type="file" id="fh-files" accept="image/*" multiple hidden>
<div class="btns"><button type="button" class="btn" data-fh-camera hidden>📷 Take photos</button><button type="button" class="btn alt" data-fh-pick>Choose from my photos</button></div>
<span class="hint">No scanner needed. Snap one page after another, or choose several from your photos at once, up to 12. Old family photos are welcome too.</span>
<p class="fh-count" aria-live="polite"></p><ul class="fh-thumbs"></ul></div>
<div class="field"><label for="fh-text">4. ${known ? 'What would you like to add or fix?' : 'Or type the story, or what\'s new since the book'}</label>
<textarea id="fh-text" name="text" rows="6" maxlength="8000" placeholder="e.g. Who moved where, marriages, grandchildren, who farms the home place now, a date the book got wrong"></textarea></div>
<div class="field"><label for="fh-source">Name of the book <span class="hint">(if it came from one)</span></label><input type="text" id="fh-source" name="source" maxlength="200" placeholder="e.g. our town's 1982 history book"></div>
<div class="grid2">
<div class="field"><label for="fh-name">Your name</label><input type="text" id="fh-name" name="name" maxlength="120" autocomplete="name"></div>
<div class="field"><label for="fh-email">Your email <span class="hint">(never shown)</span></label><input type="email" id="fh-email" name="email" autocomplete="email"></div>
</div>
<div style="position:absolute;left:-9999px" aria-hidden="true"><input type="text" name="hp_site" tabindex="-1" autocomplete="off"></div>
<label class="check"><input type="checkbox" name="rights"> <span><b>Tick this box:</b> it's OK to share this (it's my family's, or I have permission), and it has no addresses, phone numbers or health details about living people.</span></label>
<p class="err" role="alert"></p>
<button class="btn" type="submit">Send it to TownTales</button>
</form>
<div class="fh-done"></div>
<p class="small">Stuck, or have a question? <a href="/contact">Contact us</a>.</p>
</section>`;
}

const how = `<ol class="phone-tips">
<li><b>Send it.</b> Photos of the pages from an old history book, or just type the story.</li>
<li><b>We check it.</b> Nothing goes on the website until we've looked at it.</li>
<li><b>Share the family's page.</b> Relatives open it and send what's new, or what needs fixing.</li>
</ol>`;

const tail = `<script src="/towntales-family-history.js?v=${ASSET_V}" defer></script>`;
const STYLE = `<style>.fh-cam{position:fixed;inset:0;z-index:2000;background:#111;color:#fff;display:flex;flex-direction:column;gap:10px;padding:12px 12px calc(12px + env(safe-area-inset-bottom))}.fh-cam p{margin:0;text-align:center;font-size:1.05rem}.fh-cam video{flex:1;min-height:0;width:100%;object-fit:contain}.fh-cam div{display:flex;gap:12px}.fh-cam button{flex:1;min-height:60px;font:700 1.15rem var(--body);border-radius:4px;border:2px solid #fff;background:transparent;color:#fff;cursor:pointer}.fh-cam .fh-snap{flex:2;background:var(--red);border-color:var(--red)}.fh-thumbs{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:12px}.fh-thumbs li{display:flex;flex-direction:column;gap:6px;align-items:center}.fh-thumbs img{width:96px;height:128px;object-fit:cover;border:2px solid var(--ink)}.fh-list{list-style:none;margin:6px 0 0;padding:0;border:2px solid var(--ink);background:#FFFEFA}.fh-list button{display:block;width:100%;text-align:left;font:inherit;background:none;border:0;border-bottom:1px solid var(--rule);padding:12px 14px;cursor:pointer}.fh-entry{background:var(--card);border:2px solid var(--ink);padding:18px;max-width:780px;display:flex;flex-direction:column;gap:10px}.fh-entry img{max-width:100%;height:auto;border:1px solid var(--rule)}.fh-entry p.fh-body{white-space:pre-wrap}</style>`;

module.exports = async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const slug = String(url.searchParams.get('slug') || '').toLowerCase();
  const fam = cleanName(url.searchParams.get('name'));
  try {
    let town = null;
    if (slug) {
      const rows = await q(`towns?slug=eq.${encodeURIComponent(slug)}&hidden=eq.false&select=slug,name,prov`);
      town = rows[0];
      if (!town) return notFound(res, 'We couldn\'t find that town.');
    }
    const s = encodeURIComponent(slug);

    if (town && fam.length >= 2) {
      const items = await q(`items?town=eq.${s}&family=ilike.${likeExact(fam)}&status=eq.published&select=id,title,body,image_url,source,contributor,created_at&order=created_at,title,id`, { all: true });
      const name = fam === fam.toLowerCase() ? fam.replace(/(^|[ '-])\p{L}/gu, (c) => c.toUpperCase()) : fam;
      const entry = (i) => `<article class="fh-entry"><h3>${esc(i.title)}</h3>` +
        (/^https:\/\//.test(i.image_url || '') ? `<a href="${esc(i.image_url)}" target="_blank" rel="noopener"><img src="${esc(i.image_url)}" alt="${esc(i.title)}" loading="lazy"></a>` : '') +
        (i.body ? `<p class="fh-body">${esc(i.body)}</p>` : '') +
        `<p class="small muted">Shared by ${esc(i.contributor || 'a family member')}${i.source ? ` · From: ${esc(i.source)}` : ''}</p></article>`;
      const main = `<div class="rm">${STYLE}<section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a> › <a href="/${esc(town.slug)}">${esc(town.name)}</a> › <a href="/${esc(town.slug)}/family-history">Family histories</a></p>
<h1>The ${esc(name)} family of ${esc(town.name)}</h1>
<p class="lede">Part of this family? Add what's new, or fix anything that's wrong.</p>
<p><a class="btn" href="#send">Add to or correct this story</a></p>
${items.length ? items.map(entry).join('') : `<div class="empty">Nothing is published for the ${esc(name)} family yet. Be the first.</div>`}
</section>${form(town, name)}</div>${tail}`;
      return send(res, 200, page({
        title: `The ${name} family of ${town.name}, ${PROV[town.prov] || town.prov} | TownTales`,
        desc: `Family history of the ${name} family of ${town.name}: stories and book pages shared by the family.`,
        canonical: SITE + famUrl(town.slug, name), main, noindex: !items.length,
      }), 'public, s-maxage=300, stale-while-revalidate=3600');
    }

    // Families that already have something published (newest first), for one town or all.
    const rows = await q(`items?family=not.is.null&status=eq.published${town ? `&town=eq.${s}` : ''}&select=town,family&order=created_at.desc,id`, { all: true });
    const seen = new Map();
    for (const r of rows) {
      const k = r.town + '|' + r.family.toLowerCase();
      if (!seen.has(k)) seen.set(k, r);
    }
    const list = [...seen.values()].slice(0, 300);
    const label = (r) => `The ${esc(r.family)} family${town ? '' : ` <span class="muted">· ${esc(r.town.replace(/-[a-z]{2}$/, '').split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '))}</span>`}`;
    const main = `<div class="rm">${STYLE}<section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a>${town ? ` › <a href="/province/${esc(PROV_SLUG[town.prov] || '')}">${esc(PROV[town.prov] || town.prov)}</a> › <a href="/${esc(town.slug)}">${esc(town.name)}</a>` : ''} › Family histories</p>
<h1>${town ? `Family histories of ${esc(town.name)}` : 'Family histories'}</h1>
<p class="lede">Is your family written up in an old history book? Send us the pages, and let the family bring the story up to date.</p>
${how}
<p><a class="btn" href="#send">Send your family's history</a></p>
${list.length ? `<h2>Families on TownTales</h2><ul class="rm-names">${list.map((r) => `<li><a href="${esc(famUrl(r.town, r.family))}"><b class="rm-name">${label(r)}</b></a></li>`).join('')}</ul>` : ''}
<p class="small">Want to show who's related to whom? <a href="/#families">Build a family tree</a>. Have the whole book? <a href="/share-a-book">Send every page here</a>.</p>
</section>${form(town, '')}</div>${tail}`;
    send(res, 200, page({
      title: town ? `Family histories of ${town.name}, ${PROV[town.prov] || town.prov} | TownTales` : 'Family histories: share and update your family\'s story | TownTales',
      desc: 'Send your family\'s pages from an old town history book and let relatives add updates and corrections. Free, no scanner needed.',
      canonical: SITE + (town ? `/${town.slug}/family-history` : '/family-history'), main, noindex: !!town && !list.length,
    }), 'public, s-maxage=300, stale-while-revalidate=3600');
  } catch (e) {
    console.error('family history failed', slug, fam, e && e.message);
    res.statusCode = 503; res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end('Please try again in a minute.');
  }
};
module.exports.cleanName = cleanName;
