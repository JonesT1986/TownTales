// /sample-book — a public "what a TownTales book looks like" page.
// Uses the watermarked, low-resolution preview pages of the Wapella showcase book (with a made-up sample family).
// No database calls: the pages are fixed pictures in /book-preview/sample/.
const { SITE, esc, page, send } = require('./_shell');

const IMG = '/book-preview/sample/';
const fig = (file, cap, big) => `<figure class="sb-fig${big ? ' sb-big' : ''}"><a href="${IMG}${file}" target="_blank" rel="noopener"><img src="${IMG}${file}" alt="${esc(cap)}" loading="lazy" width="680" height="880" draggable="false" oncontextmenu="return false"></a><figcaption>${esc(cap)}</figcaption></figure>`;

const CSS = `<style>
.sb-hero{display:grid;grid-template-columns:minmax(0,220px) 1fr;gap:28px;align-items:center;margin:8px 0 22px}
.sb-hero img{width:100%;height:auto;border-radius:6px;box-shadow:0 10px 28px rgba(0,0,0,.28)}
.sb-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:18px;margin:14px 0 26px}
.sb-fig{margin:0}.sb-fig img{width:100%;height:auto;border:1px solid #ddd;border-radius:4px;box-shadow:0 4px 14px rgba(0,0,0,.14);background:#fff;-webkit-user-select:none;user-select:none}
.sb-fig figcaption{font-size:.88em;color:#555;margin-top:6px}
.sb-big{max-width:520px}
.sb-note{background:#fff7e0;border:1px solid #e5cf8a;border-radius:10px;padding:12px 16px;margin:14px 0}
.sb-two{display:grid;grid-template-columns:minmax(0,520px) 1fr;gap:26px;align-items:start;margin:12px 0 26px}
@media(max-width:700px){.sb-hero,.sb-two{grid-template-columns:1fr}.sb-hero img{max-width:200px}}
</style>`;

const main = `${CSS}<section class="wrap stack" style="padding-top:28px">
<div class="sb-hero">
<img src="${IMG}cover.jpg" alt="Cover of the Wapella sample history book" width="680" height="880" draggable="false">
<div class="stack">
<h1>What a TownTales book looks like</h1>
<p class="lede">A real town history book is 60 to 90 pages: written chapters, photographs and postcards, a source for every fact, a Roll of Remembrance with every name, and, if you choose, your own family's tree and stories. This is a sample, built from Wapella, Saskatchewan.</p>
<div class="btns"><a class="btn" href="/sample-book/read">Read the whole sample book</a><a class="btn alt" href="/#towns">Find your town</a></div>
</div></div>
<p class="sb-note"><b>About the family in this sample.</b> The Lindgren family is made up. We added it only to show what family pages look like. In a real book these pages hold your own family's tree and the stories and photographs you share. People still living show by first name only.</p>
<p class="small muted">Pages are low-resolution previews with a TownTales watermark. Some photographs are still marked "photograph to come" in this sample.</p>

<h2>The first pages</h2>
<div class="sb-grid">
${fig('p007.jpg', 'Contents: parts, chapters and the family section')}
${fig('p013.jpg', 'A written chapter, with the story of how the town began')}
${fig('p015.jpg', 'Chapters are written from dated, sourced history')}
</div>

<h2>Your family tree, drawn as a tree</h2>
<div class="sb-two">
${fig('p072.jpg', 'The family tree page: a name plate per person, and a blank plate above each of the youngest to write in the next generation', true)}
<div class="stack">
<p>Choose the family option and your book gets a full-page tree. The oldest generation sits at the roots, each new generation grows up the branches, and married couples share a name plate.</p>
<p>Anyone still living is shown by first name only, so a printed book never gives away details of people who haven't agreed.</p>
<p><b>Room to add your own.</b> The dashed plates are left blank so you can write in new babies, missing relatives or anyone we don't know about yet, and draw the branches yourself.</p>
</div></div>

<h2>Family stories and the register</h2>
<div class="sb-grid">
${fig('p071.jpg', 'The family section opens with a short introduction')}
${fig('p073.jpg', 'A family story page, with a photograph, a caption and who shared it')}
${fig('p074.jpg', 'More family stories, one page each')}
${fig('p077.jpg', 'The Family Register lists every person by generation, with blank entries to fill in')}
${fig('p081.jpg', 'Remembered by Our Family: a ruled page to write in loved ones who have passed')}
${fig('p069.jpg', 'Names to Add: blank spots at the end of the Roll of Remembrance for anyone missing')}
</div>

<div class="sb-note" style="background:#fbf0ea;border-color:#B4512C"><b>Want extra blank spaces?</b> When you order, choose how many extra blank spaces you want: empty name plates on your family tree, blank spots in the Roll of Remembrance, blank entries in the Family Register, and lines on the "Remembered by Our Family" page for people who have passed. Write them in by hand and draw your own branches.</div>

<h2>Read the whole thing</h2>
<p>All 94 pages, from the cover to the last page. Turn the pages like a real book.</p>
<div class="btns"><a class="btn" href="/sample-book/read">Read the whole sample book</a></div>

<h2>Want one for your town or family?</h2>
<p>Every town's book is built from the history people share on TownTales. The more that's shared, the fuller the book. You can add a photograph, a story or your family tree today.</p>
<div class="btns"><a class="btn" href="/#towns">Find your town</a><a class="btn alt" href="/#upload">Share a photo or story</a></div>
</section>`;

module.exports = (req, res) => {
  const html = page({
    title: 'What a TownTales history book looks like | TownTales',
    desc: 'See sample pages from a TownTales town history book: written chapters, a drawn family tree, family stories and the family register.',
    canonical: `${SITE}/sample-book`,
    main,
    noindex: true,
  });
  send(res, html ? 200 : 500, html || 'Temporarily unavailable');
};
