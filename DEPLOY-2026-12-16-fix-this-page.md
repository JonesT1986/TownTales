# Dec 16, 2026: "Fix this page" button

## What it does
- A **Fix this page** button on every page. Visitors tap one option, add details if they like, and send.
- Reports land where they already do: #admin > Problem reports, and the morning email.
- Each report has **Draft a fix**. You see old and new wording, then **Approve** or **Reject**. Nothing changes on its own.
  - Link / picture reports: links are tested (no AI credit).
  - Typo / wrong fact: the AI drafts (uses AI credit, only when you tap).
  - Remove / something else: yours to handle.

## Deploy
1. Merge the pull request into `main`, then make sure that commit is live in Vercel (production).
2. Redeploy the Supabase `api` function (it now includes `fix.ts`). Keep its settings as they are.
No database change. No new secrets.

## Check after
Open a town page, tap Fix this page, send "Spelling or typo". In #admin > Problem reports, tap Draft a fix, then Delete the test.
