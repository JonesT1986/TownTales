# Community Books (Dec 4, 2026), branch `feat/community-books` → `release/book-orders`

## Go live, in this order
1. Supabase → SQL editor: run `db/2026-12-04-community-books.sql` (new tables and buckets only; safe to run twice).
2. `supabase functions deploy community-books --no-verify-jwt --project-ref zpqwrzsgpwwjrlbnfynn`
3. Merge the pull request into `release/book-orders`, then promote to production in Vercel.
4. Test: send a listing at /sell-your-book, then #admin → Community books → Load → Publish.

## Selling
- With no payment link, the button emails towntalesinfo@gmail.com.
- To take cards: make a Stripe Payment Link for the book's price, turn on "collect shipping address", paste it into the listing in #admin.
- Email the author each order. Pay monthly by e-transfer: price less 20%. Track it in the listing's private note.
- The terms on /sell-your-book are a draft. Have a lawyer check them, and ask an accountant about GST on these sales.
