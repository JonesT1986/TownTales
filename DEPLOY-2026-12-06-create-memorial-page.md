# Dec 6, 2026: "Create this page" on memorial pages (step 2)

Step 1 (PR #41) made a memorial page indexable only once it has approved content. This adds the free way for
families to give a page content.

## What families see
Every memorial page has a **Create this page** form (open on pages with only a name and dates; an
**Add to <name>'s page** button on pages that already have something):
- a short biography, **80 to 500 characters** (decided Dec 6: longer life stories stay with the paid Honour Page)
- family connections, up to 250 characters (parents, spouse, children), with a link to the existing "Add a family member" form
- the one free photo (replaces the old separate "Add a photo" form; same `memorial_photos` table and review queue)
- how they know it (source), their name and relationship (shown), email (never shown), a consent box

Everything is reviewed first. The thank-you message shows a status code that works at `/#status-<code>`, same as
the upload form. Honour Pages are unchanged: same offer, same price.

Once approved, the biography shows as "About <first name>" and family connections as "Family", each with
"Shared by <name>, <relationship> · Source: …". Approval sets `has_content`, so the page switches to
`index,follow`, enters the sitemap with today's `<lastmod>`, and appears in the town's "Life stories and photos" list.

## Reviewing
`/#admin` → Remembrance review → **Biographies and family**. Edit the text if needed, then Approve or Decline.
Approving a new biography or family block replaces the page's earlier one. Photos sent with the form appear under
**Photos waiting**, as before.

## What changed
| Change | Where |
|---|---|
| `memorial_contributions` table (email private), `submit_memorial_page()`, `memorial_contribution_decide()`, `submission_status()` now includes memorial additions and photos, `memorial_photos.batch_code`, `has_content` counts approved additions | `db/2026-12-06-create-memorial-page.sql` (**applied Dec 6** as migration `create_memorial_page`) |
| Form, biography and family sections | `api/remembrance.js` |
| Form handling, admin queue | `towntales-extra.js`, `towntales-extra.css`; script versions bumped in `api/_shell.js` and `api/page.js` |
| Admin actions `page-queue`, `page-decide` | `supabase/functions/photos/index.ts` |
| Tests | `test/create-page.mjs` (new), `test/fixtures.js`, `test/memorial-indexing.mjs` |

## Deploy (in this order)
1. Database: done.
2. Supabase function `photos`: `npx supabase functions deploy photos --project-ref zpqwrzsgpwwjrlbnfynn --no-verify-jwt`
   (only adds two actions; the photo queue is unchanged).
3. Website: merge to `release/book-orders`, then deploy that commit to **production** (merging alone only makes a
   preview build).

## Check after deploy
- A name-only page, e.g. https://www.towntales.ca/moose-jaw-sk/remembrance/moose-jaw-sk-marjory-quest: the
  "Create this page" form is open; still `noindex,follow`.
- Send a test biography from it, note the code, open `/#status-<code>`: "Biography of …, Received".
- `/#admin` → Biographies and family: it's there. Approve it: the page shows "About …", view source says
  `index,follow`, and within the hour it's in `sitemap-remembrance-1.xml`. Then decline or edit it as needed.

## Tests
`node test/create-page.mjs`, `node test/memorial-indexing.mjs`, `node test/run-pages.js`.
