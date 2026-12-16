// Run: node --experimental-strip-types test/fix-page.mjs
// "Fix this page" drafts and approvals, with a fake database, AI and web (no network).
import assert from "node:assert/strict";
import { fixDraft, fixApply, checkLink, safeUrl, townOf, LINK, TYPO } from "../supabase/functions/api/fix.ts";

const id = (n) => `00000000-0000-0000-0000-00000000000${n}`;
function fakeDb(t) {
  return { from: (name) => {
    let rows = t[name], patch = null;
    const q = {
      select: () => q, limit: () => q, update: (p) => ((patch = p), q),
      eq: (k, v) => ((rows = rows.filter((r) => r[k] === v)), q),
      maybeSingle: async () => ({ data: rows[0] ? { ...rows[0] } : null }),
      then: (ok) => { if (patch) rows.forEach((r) => Object.assign(r, patch)); ok({ data: rows, error: null }); },
    };
    return q;
  } };
}
const tables = () => ({
  reports: [{ id: id(1), what: "Page: Wapella", text: TYPO + "\n\nelevater is spelled wrong", town: "wapella-sk", done: false },
            { id: id(2), what: "Page: Wapella", text: LINK, town: "wapella-sk", done: false },
            { id: id(3), what: "Page", text: "Something should be removed", town: "wapella-sk", done: false }],
  timeline: [{ id: id(4), town: "wapella-sk", title: "First elevater", body: "An elevater opened.", label: "1900", cite: "", item_ids: [id(5)] }],
  items: [{ id: id(5), town: "wapella-sk", status: "published", title: "Elevator", body: "An elevator opened.", date_label: "1900", source: "Book", source_url: "https://example.com/old" }],
});
const json = (body, status = 200) => ({ body, status });
const web = async (u) => u.endsWith("/old") ? new Response(null, { status: 301, headers: { location: "/new" } }) : new Response("ok");

// Addresses on private networks are never opened.
for (const u of ["http://127.0.0.1/", "http://localhost/", "http://[::1]/", "http://a.internal/", "ftp://example.com/", "http://2130706433/"]) assert.equal(safeUrl(u), null, u);
assert.equal((await checkLink("https://example.com/old", web)).to, "https://example.com/new");
assert.equal((await checkLink("https://example.com/x", async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/" } }))).ok, false);
assert.equal((await checkLink("https://example.com/x", async () => new Response("", { status: 404 }))).ok, false);
assert.equal(townOf({ text: "x\n\nPage: https://www.towntales.ca/#t-wapella-sk" }), "wapella-sk");

// Typo: the AI's suggestion is filtered, nothing changes until approved, stale drafts are refused.
let t = tables(), ctx = { db: fakeDb(t), json, ai: async () => ({ note: "Spelling.", changes: [
  { table: "timeline", id: id(4), fields: { title: "First elevator", body: "An elevator opened.", item_ids: "x" } },
  { table: "items", id: id(9), fields: { title: "not ours" } },
  { table: "reports", id: id(1), fields: { done: "true" } },
] }) };
const d = (await fixDraft(ctx, { id: id(1) })).body;
assert.equal(d.changes.length, 1);
assert.deepEqual(Object.keys(d.changes[0].fields), ["title", "body"]);
assert.equal(t.timeline[0].title, "First elevater");
assert.equal((await fixApply(ctx, { id: id(1), changes: [{ ...d.changes[0], before: { title: "old", body: "old" } }] })).status, 409);
assert.equal(t.timeline[0].title, "First elevater");
assert.equal((await fixApply(ctx, { id: id(1), changes: d.changes })).body.changed, 1);
assert.equal(t.timeline[0].title, "First elevator");
assert.equal(t.reports[0].done, true);
assert.equal((await fixApply(ctx, { id: id(1), changes: d.changes })).status, 409);

// Broken link: checked without the AI. Removal: never drafted.
t = tables(); ctx = { db: fakeDb(t), json, fetcher: web, ai: async () => { throw new Error("must not be called"); } };
const l = (await fixDraft(ctx, { id: id(2) })).body;
assert.equal(l.changes[0].fields.source_url, "https://example.com/new");
assert.equal((await fixDraft(ctx, { id: id(3) })).body.changes.length, 0);
console.log("fix-page: all checks passed");
