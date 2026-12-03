// /milestones: towns celebrating a milestone birthday (50, 75, 100, 125 … years) this calendar year.
// Fully server-rendered, one small query (est = a milestone year), so it never loads the whole towns table.
// Same rule as the town pages and the app (api/_milestones.js).
const { SITE, PROV, esc, q, page, send, notFound } = require('./_shell');
const MS = require('./_milestones');

module.exports = async (req, res) => {
  try {
    const year = MS.yearNow();
    const years = [];
    for (let n = 50; year - n >= 1000; n += 25) years.push(year - n);
    const towns = await q(`towns?hidden=eq.false&est=in.(${years.join(',')})&select=slug,name,prov,est&order=name`, { all: true });
    const list = MS.celebrating(towns, year);

    // Group by size: "125 years" heading, then its towns A–Z.
    const groups = [];
    for (const t of list) {
      const g = groups[groups.length - 1];
      if (g && g.n === t.ms) g.towns.push(t); else groups.push({ n: t.ms, towns: [t] });
    }
    const body = groups.length
      ? groups.map((g) => `<section class="stack"><h2>${g.n} years <span class="muted small">(founded ${year - g.n})</span></h2>
<ul class="tt-ms-list">${g.towns.map((t) => `<li><a href="/${esc(t.slug)}"><b>${esc(t.name)}</b><span class="muted small">${esc(PROV[t.prov] || t.prov)}</span></a></li>`).join('')}</ul></section>`).join('')
      : `<p class="lede">No towns on TownTales have a milestone birthday this year yet. Know of one? <a href="/#addtown">Add your town</a> with its founding year and it will show up here when its year comes.</p>`;

    const main = `<style>${MS.CSS}</style><section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a> › Town birthdays</p>
<p class="eyebrow">Celebrating in ${year}</p><h1>Towns with a milestone birthday in ${year}</h1>
<p class="lede">A town celebrates a milestone when it turns 50, 75, 100, 125 years old, and every 25 years after that. Counted from the founding year on each town's page. ${list.length ? `That's ${list.length} ${list.length === 1 ? 'town' : 'towns'} this year.` : ''}</p>
${body}
<div class="btns"><a class="btn" href="/#upload">Share a photo or story</a><a class="btn alt" href="/#addtown">Add your town</a></div>
</section>`;

    const html = page({
      title: `Towns Celebrating a Milestone Birthday in ${year} | TownTales`,
      desc: `Small towns turning 50, 75, 100, 125 years or more in ${year}, with their history, photos and timelines on TownTales.`,
      canonical: SITE + '/milestones', main,
    });
    if (!html) return notFound(res);
    send(res, 200, html);
  } catch (e) {
    notFound(res, 'This page is taking a moment. Please try again shortly.');
  }
};
