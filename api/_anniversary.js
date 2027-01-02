// Free anniversary packs. Each town with a big birthday this year gets its own Facebook picture and cover.
//   /anniversary           what it is, and the list of towns
//   /anniversary/<town>    that town's pictures to download, with words to post (?lang=fr for French)
//   /anniversary/example   the same page for Rockglen, as a sample
// Pictures are drawn by scripts/anniversary/draw.py and saved in /anniversary/2027/.
const { SITE, PROV, esc, page, send, notFound } = require('./_shell');
const TOWNS = require('./_anniversary-towns');

const EMAIL = 'towntalesinfo@gmail.com';
const YEAR = 2027, SAMPLE = 'rockglen-sk';
const pic = (slug, kind, fr) => `/anniversary/${YEAR}/${slug}-${kind}${fr ? '-fr' : ''}.jpg`;
const ageOf = (t) => YEAR - Number(t.est);
const mail = (subject) => `mailto:${EMAIL}?subject=${encodeURIComponent(subject)}`;

const CSS = `<style>
.fp-pics{display:grid;gap:26px;grid-template-columns:minmax(0,1fr)}
.fp-pics figure{margin:0;display:flex;flex-direction:column;gap:12px;align-items:flex-start}
.fp-pics img{display:block;width:100%;height:auto;border-radius:4px}
@media(min-width:820px){.fp-pics{grid-template-columns:minmax(0,5fr) minmax(0,8fr);align-items:start}}
.fp-words{white-space:pre-wrap;background:var(--card,#fff);border:1px solid var(--rule,#D3C8B0);border-radius:4px;padding:16px 18px;margin:0;max-width:62ch}
.fp-grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));list-style:none;padding:0;margin:0}
.fp-grid a{display:block;text-decoration:none}
.fp-grid img{display:block;width:100%;height:auto;aspect-ratio:1;border-radius:4px;margin-bottom:6px}
</style>`;

const WORDS = {
  en: {
    eyebrow: 'Free anniversary pack', h1: (t) => `${t.name} turns ${ageOf(t)}`,
    lede: 'These pictures were drawn for your town and nobody else. They are free. Use them on your Facebook page, your website or a poster.',
    post: 'For a Facebook post', cover: 'For the top of your Facebook page', dl: 'Download picture', dlc: 'Download cover',
    say: 'Words you can post with it', copy: 'Copy the words', done: 'Copied', see: (t) => `See ${t.name}'s page`, other: 'Version française', wrong: 'Is the date wrong, or does your town count from another year?', fix: 'Tell us and we will redraw it, free.',
    words: (t, slug) => `${t.name} turns ${ageOf(t)} this year! ${t.en}.\n\nWhat do you remember about growing up here? Share an old photo or a story at towntales.ca/${slug}`,
  },
  fr: {
    eyebrow: 'Trousse anniversaire gratuite', h1: (t) => `${t.name} fête ses ${ageOf(t)} ans`,
    lede: 'Ces images ont été dessinées pour votre municipalité et pour aucune autre. Elles sont gratuites. Utilisez-les sur votre page Facebook, votre site Web ou une affiche.',
    post: 'Pour une publication Facebook', cover: 'Pour le haut de votre page Facebook', dl: "Télécharger l'image", dlc: 'Télécharger la couverture',
    say: "Un texte à publier avec l'image", copy: 'Copier le texte', done: 'Copié', see: (t) => `Voir la page de ${t.name}`, other: 'English version', wrong: "La date est inexacte, ou vous comptez à partir d'une autre année?", fix: "Écrivez-nous et nous referons l'image gratuitement.",
    words: (t, slug) => `${t.name} fête ses ${ageOf(t)} ans cette année! ${t.fr}.\n\nQuels sont vos souvenirs d'ici? Partagez une vieille photo ou une histoire : towntales.ca/${slug}`,
  },
};

function townPage(slug, fr) {
  const t = TOWNS[slug], w = WORDS[fr ? 'fr' : 'en'], here = `/anniversary/${slug}`;
  const fig = (kind, title, label, width, height) => `<figure><h2>${title}</h2><img src="${pic(slug, kind, fr)}" width="${width}" height="${height}" alt="${esc(`${w.h1(t)}. ${fr ? t.fr : t.en}.`)}"><a class="btn" href="${pic(slug, kind, fr)}" download="${slug}-${kind}.jpg">${label}</a></figure>`;
  const main = `${CSS}<section class="wrap stack" style="padding-top:22px"${fr ? ' lang="fr"' : ''}>
<p class="crumbs"><a href="/">TownTales</a> › <a href="/anniversary">${fr ? 'Anniversaires' : 'Anniversaries'}</a> › ${esc(t.name)}</p>
<p class="eyebrow">${w.eyebrow}</p><h1>${esc(w.h1(t))}</h1><p class="lede">${esc(w.lede)}</p>
${t.fr ? `<p><a href="${here}${fr ? '' : '?lang=fr'}">${w.other}</a></p>` : ''}
<div class="fp-pics">${fig('post', w.post, w.dl, 1200, 1200)}${fig('cover', w.cover, w.dlc, 1640, 924)}</div>
<h2>${w.say}</h2><p class="fp-words" id="fp-words">${esc(w.words(t, slug))}</p>
<div class="btns"><button class="btn" type="button" id="fp-copy" data-done="${w.done}">${w.copy}</button><a class="btn alt" href="/${slug}">${esc(w.see(t))}</a></div>
<p>${esc(w.wrong)} <a href="${esc(mail(`${t.name} ${YEAR}`))}">${esc(w.fix)}</a></p>
</section>
<script>document.getElementById('fp-copy').addEventListener('click',function(){var b=this,e=document.getElementById('fp-words'),ok=function(){b.textContent=b.dataset.done},sel=function(){var r=document.createRange();r.selectNodeContents(e);var s=getSelection();s.removeAllRanges();s.addRange(r);try{if(document.execCommand('copy'))ok()}catch(x){}};navigator.clipboard?navigator.clipboard.writeText(e.textContent).then(ok,sel):sel()})</script>`;
  const html = page({ title: `${w.h1(t)} | TownTales`, desc: w.lede, canonical: SITE + here, main, noindex: true });
  // When the page is shared, show the town's own picture.
  return html && html.replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${SITE}${pic(slug, 'post', fr)}">`).replace('og:image:height" content="630"', 'og:image:height" content="1200"');
}

function listPage() {
  const all = Object.entries(TOWNS).sort((a, b) => a[1].name.localeCompare(b[1].name, 'en-CA'));
  const s = TOWNS[SAMPLE], prov = (slug) => PROV[slug.split('-').pop().toUpperCase()] || '';
  const main = `${CSS}<section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a> › Anniversaries</p>
<p class="eyebrow">Free for towns</p><h1>A free picture for your town's big birthday</h1>
<p class="lede">Is your town turning 50, 75, 100 or more this year? We draw it a picture of its own for Facebook, and a matching cover for the top of the page. There is nothing to pay and nothing to sign up for.</p>
<div class="fp-pics"><figure><img src="${pic(SAMPLE, 'post')}" width="1200" height="1200" alt="Facebook picture for ${s.name}, which turns ${ageOf(s)} in ${YEAR}"></figure><figure><img src="${pic(SAMPLE, 'cover')}" width="1640" height="924" alt="Matching Facebook cover for ${s.name}"><a class="btn" href="/anniversary/${SAMPLE}">See ${s.name}'s pack</a></figure></div>
</section>
<section class="wrap stack"><h2>${all.length} towns with a pack in ${YEAR}</h2>
<ul class="fp-grid">${all.map(([slug, t]) => `<li><a href="/anniversary/${slug}"><img src="${pic(slug, 'post')}" width="300" height="300" loading="lazy" alt=""><b>${esc(t.name)}</b><br><span class="muted small">${ageOf(t)} years, ${esc(prov(slug))}</span></a></li>`).join('')}</ul></section>
<section class="wrap stack"><h2>Not on the list?</h2><p>Tell us your town and the year it began. We will draw one for you, free.</p>
<div class="btns"><a class="btn" href="${esc(mail('A free anniversary picture for our town'))}">Email ${EMAIL}</a></div></section>`;
  return page({ title: 'Free anniversary pictures for towns | TownTales', desc: 'A free Facebook picture and cover, drawn for each town with a big birthday this year.', canonical: SITE + '/anniversary', main, noindex: true });
}

module.exports = async (req, res) => {
  const p = new URL(req.url, 'http://localhost').searchParams;
  const slug = p.get('example') ? SAMPLE : String(p.get('pack') || '').toLowerCase();
  if (slug && !Object.prototype.hasOwnProperty.call(TOWNS, slug)) return notFound(res);
  const html = slug ? townPage(slug, p.get('lang') === 'fr' && !!TOWNS[slug].fr) : listPage();
  if (!html) return notFound(res);
  send(res, 200, html);
};
