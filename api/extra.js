// One handler for the add-on pages (keeps the site under Vercel's 12-function limit on the Hobby plan).
//   ?kind=boot         → town list + counts for the app's first paint (_boot.js)
//   ?kind=book         → /<town>/book               (_book.js)
//   ?kind=family       → /<town>/family/<surname>   (_family-report.js)
//   ?kind=partners     → /partners/funeral-homes    (_partners.js)
//   ?kind=anniversary  → /anniversary               (_anniversary.js)
//   ?kind=rm           → /rm and /rm/<slug>         (_rm.js)
//   ?kind=donors       → /donors                    (_donors.js)
//   ?kind=milestones   → /milestones                (_milestones-page.js)
//   ?kind=sample       → /sample-book               (_sample-book.js)
const PAGES = {
  boot: () => require('./_boot'),
  book: () => require('./_book'),
  family: () => require('./_family-report'),
  partners: () => require('./_partners'),
  anniversary: () => require('./_anniversary'),
  rm: () => require('./_rm'),
  donors: () => require('./_donors'),
  community: () => require('./_community'),
  milestones: () => require('./_milestones-page'),
  sample: () => require('./_sample-book'),
};
module.exports = (req, res) => {
  const kind = new URL(req.url, 'http://localhost').searchParams.get('kind');
  const load = PAGES[kind];
  if (!load) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain'); return res.end('Not found'); }
  return load()(req, res);
};
