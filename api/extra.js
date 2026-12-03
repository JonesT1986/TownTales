// One handler for the add-on pages (keeps the site under Vercel's 12-function limit on the Hobby plan).
//   ?kind=book         → /<town>/book               (_book.js)
//   ?kind=family       → /<town>/family/<surname>   (_family-report.js)
//   ?kind=partners     → /partners/funeral-homes    (_partners.js)
//   ?kind=anniversary  → /anniversary               (_anniversary.js)
//   ?kind=rm           → /rm and /rm/<slug>         (_rm.js)
//   ?kind=donors       → /donors                    (_donors.js)
//   ?kind=milestones   → /milestones                (_milestones-page.js)
//   ?kind=edit         → /edit and /edit/<id>        (_edit.js)
//   ?kind=tree         → /<town>/tree[/new|/<id>]   (_tree.js, needs FAMILY_TREES=1)
//   ?kind=treeex       → /family-tree-example       (_tree-example.js)
//   ?kind=honourex     → /honour-example            (_honour-example.js)
const PAGES = {
  book: () => require('./_book'),
  family: () => require('./_family-report'),
  partners: () => require('./_partners'),
  anniversary: () => require('./_anniversary'),
  rm: () => require('./_rm'),
  donors: () => require('./_donors'),
  milestones: () => require('./_milestones-page'),
  edit: () => require('./_edit'),
  tree: () => require('./_tree'),
  treeex: () => require('./_tree-example'),
  honourex: () => require('./_honour-example'),
};
module.exports = (req, res) => {
  const kind = new URL(req.url, 'http://localhost').searchParams.get('kind');
  const load = PAGES[kind];
  if (!load) { res.statusCode = 404; res.setHeader('Content-Type', 'text/plain'); return res.end('Not found'); }
  return load()(req, res);
};
