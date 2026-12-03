// /honour-example: a clearly-labelled sample Honour Page and certificate, plus the tiers.
// Static, fictional person, no database. noindex (sample content shouldn't rank).
const { SITE, page, send } = require('./_shell');

const svg = (label, bg) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 480"><rect width="400" height="480" fill="${bg}"/><circle cx="200" cy="180" r="62" fill="#7a6a5c"/><rect x="120" y="262" width="160" height="170" rx="30" fill="#7a6a5c"/><text x="200" y="462" text-anchor="middle" font-family="Georgia,serif" font-size="20" fill="#4a3e33">${label}</text></svg>`);

const CSS = `
.hx-note{background:#FFF3CD;border:2px solid var(--ink);padding:12px 16px;max-width:760px;font-size:1rem}
.hx-tiers{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));max-width:900px}
.hx-tier{background:var(--card);border:2px solid var(--ink);padding:16px 18px;display:flex;flex-direction:column;gap:6px}
.hx-tier.best{box-shadow:6px 6px 0 var(--wheat)}
.hx-tier .pr{font:700 1.8rem/1 Georgia,serif}
.hx-tier ul{margin:4px 0 0;padding-left:20px}
.hx-demo{border:2px dashed var(--rule);padding:18px;max-width:820px;background:var(--paper,#fff)}
.hx-cert{max-width:520px;margin:0 auto;background:#FFFDF7;border:3px double #7A5A2E;outline:8px solid #FFFDF7;box-shadow:0 0 0 10px #C9A86A,0 6px 20px rgba(0,0,0,.15);padding:30px 28px;text-align:center;font-family:Georgia,"Times New Roman",serif;color:#2B2118}
.hx-cert .k{letter-spacing:.2em;text-transform:uppercase;font-size:.75rem;color:#7A5A2E;margin:0}
.hx-cert h3{font-size:2rem;line-height:1.1;margin:12px 0 4px}
.hx-cert .d{color:#7A2E22;margin:0 0 12px;font-size:1.1rem}
.hx-cert img{width:120px;height:144px;object-fit:cover;border:1px solid #C9A86A;padding:4px;background:#fff}
.hx-cert hr{width:40%;border:0;border-top:1px solid #C9A86A;margin:12px auto}
.hx-cert p{margin:4px 0}.hx-cert .by{font-style:italic;font-size:1.05rem;margin-top:12px}
.hx-cert .u{font:.75rem/1.4 system-ui,sans-serif;color:#5C4F3F;word-break:break-all;margin-top:14px}
.hx-cert .b{font:700 .72rem/1 system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#7A5A2E;margin-top:10px}
`;

module.exports = (req, res) => {
  const p1 = svg('sample photo', '#cbbfa9'), p2 = svg('sample photo', '#d9cfba'), p3 = svg('sample photo', '#c2b59d');
  const main = `<style>${CSS}</style><section class="wrap stack" style="padding-top:22px">
<p class="crumbs"><a href="/">TownTales</a> › Honour Page example</p>
<p class="eyebrow">Example</p><h1>What an Honour Page looks like</h1>
<p class="lede">An Honour Page gives someone from your family a lasting page with photos and their life story. The Full option also includes a certificate you can print and frame. Below is a sample so you can see exactly what you would get.</p>
<p class="hx-note"><b>Sample only.</b> Eleanor Whitfield is a made-up person and the photos are placeholders. Nothing on this page is a real record.</p>

<h2>The page</h2>
<div class="hx-demo">
<section class="hn-page stack">
<p class="eyebrow">In memory of</p><h3 style="font:700 2.2rem/1.1 Georgia,serif;margin:0">Eleanor Whitfield</h3>
<p class="muted">1911 – 1994 · Resting at Sample Cemetery</p>
<div class="hn-photos"><figure class="lead"><img src="${p1}" alt="Sample photo" style="max-height:340px"><figcaption>Eleanor at the farm, about 1948</figcaption></figure>
<figure><img src="${p2}" alt="Sample photo"><figcaption>Harvest crew, 1952</figcaption></figure>
<figure><img src="${p3}" alt="Sample photo"><figcaption>Church picnic</figcaption></figure></div>
<div class="hn-story"><h2>Eleanor's story</h2>
<p>Eleanor came to the district as a young teacher and stayed for sixty years. She taught in the one-room school, played piano at church, and never turned away a hungry neighbour.</p>
<p>Her family still gathers at the old farmhouse every summer. This is where her story is kept, in their words.</p></div>
<p class="hn-placed">Placed by The Whitfield family · December 2026</p>
</section></div>

<h2>The certificate <span class="muted small">(Full option)</span></h2>
<p>Printed from the page in one click, or saved as a PDF. Letter size, with a gold double border.</p>
<div class="hx-cert">
<p class="k">In loving memory of</p><h3>Eleanor Whitfield</h3><p class="d">1911 – 1994</p>
<img src="${p1}" alt="">
<hr><p>Born 1911</p><p>Died 1994</p><p>Resting at Sample Cemetery</p><p>Sampletown, Saskatchewan</p><hr>
<p class="by">Remembered and honoured by The Whitfield family, December 2026</p>
<p class="u">Their story lives at<br>${SITE}/your-town/remembrance/…</p>
<p class="b">TownTales · Every town has a story. Let's keep it.</p>
</div>

<h2>Options</h2>
<div class="hx-tiers">
<div class="hx-tier"><b>Basic</b><span class="pr">$9.99</span><ul><li>1 photo</li><li>Life story</li></ul></div>
<div class="hx-tier"><b>Standard</b><span class="pr">$19.99</span><ul><li>Up to 3 photos</li><li>Life story</li></ul></div>
<div class="hx-tier best"><b>Full</b><span class="pr">$29</span><ul><li>Up to 6 photos</li><li>Life story</li><li>Printable certificate</li></ul></div>
</div>
<p class="small muted">Optional video add-on, up to 60 seconds, on any option. Listing a name on TownTales is always free. Every page is checked by a volunteer before it goes live.</p>
<div class="btns"><a class="btn" href="/#towns">Find your town</a></div>
</section>`;
  send(res, 200, page({
    title: 'Honour Page example | TownTales',
    desc: 'See a sample TownTales Honour Page and printable certificate before you create one for your family.',
    canonical: `${SITE}/honour-example`, main, noindex: true,
  }));
};
