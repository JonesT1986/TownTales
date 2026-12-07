# Dec 6, 2026: Follow button, notifications bell, book-stage celebration emails

## What it does
- **Follow** button on town pages, RM pages (`/rm/<slug>`) and memorial pages. Needs a free account (same sign-in as Family trees). Signed-out visitors are sent to sign in/create an account, then the follow is saved and they are returned to the page.
- **Following** bell in the header (signed-in only): badge with new things since they last looked, list of followed pages with what changed, unfollow, and a tick box "Email me about the book" (towns).
- **Notifications** (in the bell) when a followed page gains: published history (towns and RMs), teams/athletes (towns), places (RMs), photo / Honour Page / life story (memorial pages).
- **Celebration email** (Resend, same sender as book emails) to town followers when the town's book reaches **Book goal, Hardcover goal, Big Book goal, or the finished book**. Once per person per stage. Only people already following when the stage was reached; stages a town had already reached before someone followed never email them.

## Files
`towntales-follow.js` (button + bell), `api/page.js` and `api/_shell.js` (load it), `db/2026-12-06-follow.sql`, `supabase/functions/follow-notify/index.ts`.
No new Vercel function (stays at 12).

## Deploy order
1. **Database:** run `db/2026-12-06-follow.sql` (additive, safe to run twice). Triggers only write when somebody follows the page, and swallow their own errors, so they can't block uploads or Muse.
2. **Email function:** deploy `follow-notify` (verify_jwt OFF; it checks its own key). Add Supabase secret `FOLLOW_NOTIFY_KEY` (any long random string). `RESEND_API_KEY` already exists.
3. **Schedule:** in the SQL editor:
   `select vault.create_secret('https://zpqwrzsgpwwjrlbnfynn.supabase.co/functions/v1/follow-notify', 'follow_notify_url');`
   `select vault.create_secret('<same key as FOLLOW_NOTIFY_KEY>', 'follow_notify_key');`
   `select cron.schedule('follow-tick', '*/10 * * * *', 'select public.follow_tick()');`
4. **Website:** merge to `release/book-orders` (Vercel production deploys from it).

Until step 1 is done the Follow button shows but following fails with "Couldn't do that just now".

## Check after deploy
- Sign out, open any town page, tap Follow: goes to sign-in; after signing in you land back on the page already following.
- Header shows "Following"; open it, see the page listed.
- Test email (sends one sample, marks nobody): POST to the function with header `x-notify-key` and `{"action":"test","to":"you@example.com","town":"<slug>","stage":"book"}`.
- Supabase email confirmation: new accounts may need to confirm email (see Family trees note).

## Not included
Town followers aren't notified about new memorial names in that town (too noisy); email for ordinary page updates (bell only, as asked).
