# Working rules for this site

## Getting changes live
The owner does not merge pull requests. Finishing the job includes putting it live.

1. Work on a branch, then run the checks below.
2. Open a pull request, then merge it into `main` yourself. Do not wait for the owner.
3. Merging to `main` makes Vercel publish the site. Confirm the production deployment succeeded, then say in one or two plain sentences what is now live.

If a check or the deployment fails, fix it before calling the work done. If you are not able to merge, say so plainly and give the pull request link.

Some changes need more than a merge: a database script in `db/` or a redeploy of the Supabase `api` function. Merging alone does not do those. List the extra steps in the pull request, ask the owner before running them, and do not merge site code that would break without them until they are done.

## Stop and ask the owner first
Open the pull request but do not merge it until he says yes, if the change:
- deletes pages, or changes page addresses (URLs) or redirects
- hides pages from Google (noindex, robots.txt, removing pages from the sitemap)
- touches payments, prices charged to customers, the database, logins, secrets or domain settings
- edits or removes town history, memorial or family records
- sends email to anyone

If he already asked for that exact change in the current chat, that is the yes.

## Checks before merging
- Run the tests in `test/` that cover what you changed.
- Check that every changed JavaScript file parses (`node --check`).
- Open the Vercel preview and look at one page of each type you changed.
