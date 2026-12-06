# Dec 6, 2026: memorial pages index only with content (step 1 of "Create this page")

## Why
Search Console (Dec 6): 84,131 pages "Discovered - currently not indexed". About 90k thin name-only memorial
pages went into the sitemap Nov 23-27; impressions fell from ~850-1,000/day to ~100/day. Only pages with real
content go to Google now.

## What changed
| Change | Where |
|---|---|
| `memorials.has_content`, `memorials.content_updated_at`, triggers that keep them current, backfill, `memorial_towns()` | `db/2026-12-06-memorial-has-content.sql` (**applied Dec 6** as migration `memorial_has_content`) |
| Memorial page: `index,follow` with content, `noindex,follow` without | `api/remembrance.js` (`indexable`), `api/_shell.js` (`robots` option) |
| Town `/remembrance` page: new "Life stories and photos" list linking every page with content | `api/remembrance.js` |
| Sitemap: remembrance files list only `has_content` pages, with `<lastmod>`; town `/remembrance` pages moved to `sitemap-core.xml`; no empty files listed | `api/sitemap.js` |
| Tests | `test/memorial-indexing.mjs` (new), `test/fixtures.js` (Remembrance RPC mocks, which also fixes the 503s in `run-pages.js`) |

What counts as content: an approved photo, a published Honour Page, or a note of 250+ characters (a real
biography or service record; the "Block 12, Lot 76" plot notes don't count). The cemetery data from the
original loads does not count. On Dec 6 that is **1,399 pages in 641 towns** (all from long notes; no photos or
Honour Pages are approved yet). To make notes not count, drop the note line from `memorial_content_at()` and run
`update memorials set has_content = false, content_updated_at = null; select memorial_content_refresh(memorial_id) from (select memorial_id from memorial_photos where status='published' union select memorial_id from honour_pages where status='published') x;`

## Deploy
1. Database: done.
2. Website: merge to `release/book-orders` (Vercel deploys production from it). Nothing else to deploy.
3. Search Console: Sitemaps → resubmit `https://www.towntales.ca/sitemap.xml`. Old `sitemap-remembrance-2..11.xml`
   now return empty files and drop out of the index file; remove them in Search Console if they're listed separately.

## Check after deploy
- A name-only page, e.g. https://www.towntales.ca/moose-jaw-sk/remembrance/moose-jaw-sk-marjory-quest: view source shows `noindex,follow`; not in the sitemap.
- A page with content, e.g. https://www.towntales.ca/abbey-sk/remembrance/abbey-sk-robert-jones: `index,follow`; in `sitemap-remembrance-1.xml` with `<lastmod>`.
- https://www.towntales.ca/abbey-sk/remembrance: no robots tag (indexable), "Life stories and photos" lists 3 people.
- https://www.towntales.ca/sitemap.xml lists `sitemap-core.xml` and `sitemap-remembrance-1.xml` only.
- Search Console over the next weeks: "Discovered - currently not indexed" should fall; look first at the 41
  "Crawled - not indexed" and 30 "Google chose different canonical" pages; watch impressions recover above ~100/day.

## Tests
`node test/memorial-indexing.mjs` (assertions) and `node test/run-pages.js` (renders every page).
