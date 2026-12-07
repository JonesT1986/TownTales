# Dec 6, 2026: memorial video links

Families can link a tribute or service video from the **Create this page** form (step 2). It needs no video
hosting and no monthly cap. Direct video upload is still the plan for step 3, for families without a video online.

## What families see
- A new optional field: **Link to a memorial video**. One link per send, up to **3 videos per page**.
- **YouTube and Vimeo** play on the page. The page shows a thumbnail we keep a copy of, plus a play button. The player
  (`youtube-nocookie.com` / Vimeo with `dnt=1`) loads only when someone presses play, so YouTube and Vimeo get nothing
  from visitors who don't. Unlisted Vimeo links (with the hash) work. Unlisted YouTube links work too.
- **Any other site** (Facebook, a funeral home's tribute page) shows as a plain "Watch the tribute video" link with
  `rel="nofollow ugc"`.
- Each video shows its title and "Shared by <name>, <relationship>". Everything is reviewed first and has the same
  status code as the rest of the form ("Video for <name>" on the status page).

## Google
A video link alone does **not** make a page indexable. The page still needs a biography, family block, photo,
Honour Page or long note. `memorial_content_at()` ignores videos, so a video-only page stays `noindex,follow` and
out of the sitemap.

## Reviewing
`/#admin` → Remembrance review → **Biographies, family and videos**. YouTube/Vimeo rows show the video's
thumbnail, channel and title (editable). Watch it, then Approve or Decline. Approving:
- checks the video can still be played on other sites (if not, it says so: decline it),
- saves the title and copies the thumbnail into storage (`honour/video/<person>/<id>.jpg`).
Links to other sites show the address and an optional "Link text" box. Open the link and check it before approving.

## Removed videos
A database job (`memorial-video-check`, pg_cron, at :07 and :37 past each hour) re-checks each YouTube/Vimeo video
about once a week through oEmbed. If a video was deleted, made private or had embedding turned off (400/401/403/404),
it disappears from the page (status `gone`). If it comes back, it shows again. Plain links to other sites aren't
checked.

## What changed
| Change | Where |
|---|---|
| `memorial_contributions`: kind `video`, video columns, status `gone`; `memorial_video_parse()`; `submit_memorial_page(..., p_video_url)`; `memorial_contribution_decide(..., p_video_title, p_video_thumb)`; `submission_status()`; `memorial_content_at()` ignores videos; `memorial_video_check()` + cron job | `db/2026-12-06-memorial-video-links.sql` (**applied Dec 6** as migrations `memorial_video_links` and `memorial_video_check_400`) |
| Video field, video section | `api/remembrance.js` |
| Click-to-play player, form handling, admin review rows | `towntales-extra.js`, `towntales-extra.css`; script versions bumped in `api/_shell.js` (22) and `api/page.js` (29) |
| oEmbed preview in the queue; thumbnail copy and title on approval | `supabase/functions/photos/index.ts` |
| Tests | `test/video-links.mjs` (new), `test/fixtures.js` |

The database change is backward compatible: the live form (no video field) and the live `photos` function keep
working because the new arguments have defaults.

## Deploy (in this order)
1. Database: done.
2. Supabase function `photos` (adds the video preview and thumbnail copy; bios, family and photos unchanged).
3. Website: merge to `release/book-orders`, then deploy that commit to **production**.

## Checks after deploy
- A name-only page has the "Link to a memorial video" field; the page is still `noindex,follow`.
- Send a YouTube link on a test page, approve it in `/#admin`: the page shows the thumbnail (from
  `supabase.co/storage/.../honour/video/`), pressing play loads the video, the page is still `noindex` if it has
  nothing else.
- `/#status-<code>` lists "Video for <name>".
