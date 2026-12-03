// /family-tree-example: a clearly-labelled sample of a branching family tree (fictional family, static, noindex).
const { SITE, page, send } = require('./_shell');

const CSS = require('./_tree-css');

const P = (n, d, x = '', cls = '') => `<div class="p ${cls}"><b>${n}</b><span>${d}</span>${x ? `<i>${x}</i>` : ''}</div>`;
const pair = (a, b) => `<div class="pair">${a}<div class="amp"></div>${b}</div>`;

module.exports = (req, res) => {
  const HP = '★ Honour Page';
  const tree = `<div class="ft"><ul><li>${pair(
    P('William Whitfield', '1884 – 1951', 'Sample Cemetery', 'hp'), P('Ada Whitfield', '1888 – 1969', 'Sample Cemetery'))}
<ul>
<li>${pair(P('Eleanor Whitfield', '1911 – 1994', HP, 'hp'), P('Robert Hale', '1908 – 1979', 'Sample Cemetery'))}
 <ul>
  <li>${P('Margaret Hale', '1938 – 2015', HP, 'hp')}<ul><li>${P('Anne', 'b. 1964', '', 'liv')}</li><li>${P('David', 'b. 1967', '', 'liv')}</li></ul></li>
  <li>${P('James Hale', '1941 – 2020', 'Sample Cemetery')}<ul><li>${P('Paul', 'b. 1970', '', 'liv')}</li></ul></li>
  <li>${P('Ruth Hale', 'b. 1946', '', 'liv')}</li>
 </ul></li>
<li>${pair(P('Thomas Whitfield', '1914 – 1943', 'Sample Cemetery'), P('Helen Whitfield', '1918 – 2004', 'Sample Cemetery'))}
 <ul><li>${P('Frank Whitfield', '1941 – 2018', 'Sample Cemetery')}<ul><li>${P('Laura', 'b. 1972', '', 'liv')}</li></ul></li></ul></li>
<li>${P('Walter Whitfield', '1919 – 1990', 'Sample Cemetery')}</li>
</ul></li></ul></div>`;

  const main = `<style>${CSS}</style><section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a> › Family tree example</p>
<p class="eyebrow">Example</p><h1>The Whitfield family tree</h1>
<p class="lede">A branching tree for one family in one town. Everyone who has rested in the district links to their own page, and anyone with an Honour Page is marked with a star.</p>
<p class="ft-note"><b>Sample only.</b> The Whitfields are a made-up family. A tree like this is built from the parent and child links your family gives us, so it only shows relationships we have been told about.</p>
<div class="ft-scroll" tabindex="0" aria-label="Sample family tree, scrolls sideways on small screens">${tree}</div>
<p class="small muted">On a phone, swipe sideways to see the whole tree.</p>
<div class="ft-key"><span class="p hp">★ Has an Honour Page</span><span class="p">On TownTales</span><span class="p" style="background:var(--sunk)">Living, shown by first name only</span></div>
<h2>How it would work</h2>
<ul class="hn-list"><li>Your family tells us who is whose parent and spouse</li><li>A volunteer checks it against the records</li><li>Living people show a first name and year only</li><li>A printable poster-size PDF for reunions</li></ul>
<div class="btns"><a class="btn alt" href="/honour-example">See an Honour Page example</a><a class="btn alt" href="/#towns">Find your town</a></div>
</section>`;
  send(res, 200, page({
    title: 'Family tree example | TownTales',
    desc: 'See a sample TownTales family tree before you build one for your family.',
    canonical: `${SITE}/family-tree-example`, main, noindex: true,
  }));
};
