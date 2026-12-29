// admin-hub (Dec 8 2026): Today list, People list, private book review links. Dec 14: Orders (paid book orders), Family trees, Delete buttons. Deploy with JWT checks off.
// Public routes (need only a review link token): review-info, review-pdf, review-answer.
// Everything else needs header x-admin-key (same key as the api function). Sends no email.
// deno-lint-ignore-file no-explicit-any
import { PDFDocument, StandardFonts, degrees, rgb } from "npm:pdf-lib@1.17.1";

const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-admin-key, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const str = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const auth = { apikey: SK, Authorization: "Bearer " + SK };

async function db(path: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(SB + "/rest/v1/" + path, { ...init, headers: { ...auth, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(t.slice(0, 300));
  return t ? JSON.parse(t) : null;
}
async function count(path: string): Promise<number | null> {
  const r = await fetch(SB + "/rest/v1/" + path, { method: "HEAD", headers: { ...auth, Prefer: "count=exact", Range: "0-0" } });
  const n = Number((r.headers.get("content-range") || "").split("/")[1]);
  return r.ok && Number.isFinite(n) ? n : null;
}

async function today() {
  const wk = new Date(Date.now() - 7 * 864e5).toISOString();
  const q: [string, string, string, string][] = [
    // key, label, query, where to go
    ["uploads", "Uploads waiting for you", "items?status=eq.pending", "queue"],
    ["urgent", "Urgent reports (private info)", "reports?done=is.false&what=like.URGENT*", "reports"],
    ["reports", "Open problem reports", "reports?done=is.false", "reports"],
    ["memorials", "Memorials waiting", "memorials?status=eq.pending", ""],
    ["pages", "Memorial page additions waiting", "memorial_contributions?status=eq.pending", ""],
    ["memphotos", "Memorial photos waiting", "memorial_photos?status=eq.pending", ""],
    ["matches", "Possible matches: a family entry and a cemetery record", "memorial_matches", ""],
    ["honour", "Honour Pages waiting", "honour_pages?status=eq.pending&paid_at=not.is.null", ""],
    ["orders", "Book orders to print or send", "book_orders?done_at=is.null", "orders"],
    ["books", "History books sent in", "book_uploads?status=eq.pending", ""],
    ["community", "Books to sell, waiting", "community_books?status=eq.pending", ""],
    ["notes", "Mistakes found in review copies", "review_notes?done=is.false", "review"],
    ["trees", "Family trees started this week", "family_trees?created_at=gte." + wk, "trees"],
    ["requests", "Book requests this week", "book_interest?created_at=gte." + wk, "people"],
    ["optin", "Said yes to emails this week", "marketing_consent?created_at=gte." + wk, "people"],
  ];
  const rows = await Promise.all(q.map(async ([key, label, path, tab]) => ({ key, label, tab, n: await count(path + (path.includes("?") ? "&" : "?") + "select=*") })));
  return { rows };
}

// Paid book orders (recorded by the book-orders function). Open ones first, then the 30 most recent finished ones.
async function ordersList() {
  const sel = "book_orders?select=*&order=paid_at.desc";
  const [open, done] = await Promise.all([db(sel + "&done_at=is.null&limit=200"), db(sel + "&done_at=not.is.null&limit=30")]);
  const orders: any[] = [...open, ...done];
  // Show the family tree by its name instead of an id.
  const ids = [...new Set(orders.map((o) => String(o.addons?.tree ?? "")).filter((x) => /^[\w-]{1,60}$/.test(x)))];
  const names: Record<string, string> = {};
  if (ids.length) for (const t of await db("family_trees?id=in.(" + ids.join(",") + ")&select=id,title")) names[String(t.id)] = t.title;
  for (const o of orders) if (o.addons?.tree) o.addons = { ...o.addons, tree_title: names[String(o.addons.tree)] ?? null };
  return { orders };
}
async function orderDone(b: any) {
  if (!UUID.test(b.id ?? "")) return json({ error: "Bad id" }, 400);
  const patch: Record<string, unknown> = {};
  if (typeof b.done === "boolean") patch.done_at = b.done ? new Date().toISOString() : null;
  if (typeof b.note === "string") patch.note = str(b.note, 1000);
  if (!Object.keys(patch).length) return json({ error: "Nothing to change" }, 400);
  const r = await db("book_orders?id=eq." + b.id, { method: "PATCH", body: JSON.stringify(patch) });
  return r && r[0] ? json({ order: r[0] }) : json({ error: "No such order" }, 404);
}

// Visitors' photos and documents that are on the site: whose they are and whether they may be printed (Dec 29 2026).
async function rightsList() {
  const items: any[] = await db("items?origin=eq.community&status=eq.published&or=(kind.in.(photo,document),image_url.like.http*)&select=id,town,title,contributor,contact_email,source,source_url,image_url,owner_rights,book_ok,towns(name)&order=book_ok.asc,created_at.desc&limit=500");
  return { items: items.map(({ towns, ...i }) => ({ ...i, town_name: towns?.name || i.town || "RM page" })) };
}
async function rightsSet(b: any) {
  if (!UUID.test(b.id ?? "") || typeof b.ok !== "boolean") return json({ error: "Bad request" }, 400);
  const [now] = await db("items?id=eq." + b.id + "&origin=eq.community&select=owner_rights");
  if (!now) return json({ error: "No such item" }, 404);
  const patch: Record<string, unknown> = { book_ok: b.ok };
  if (b.ok && now.owner_rights !== "own") patch.owner_rights = "permission";
  const r = await db("items?id=eq." + b.id + "&origin=eq.community&select=id,owner_rights,book_ok", { method: "PATCH", body: JSON.stringify(patch) });
  return json({ item: r[0] });
}

async function peopleList() {
  await db("rpc/people_sync", { method: "POST", body: "{}" });
  const all: any[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const page = await db("people?hidden=is.false&select=*&order=created_at.desc,id&limit=1000&offset=" + from);
    all.push(...page); if (page.length < 1000) break;
  }
  return { people: all };
}
async function peopleSave(b: any) {
  const patch: Record<string, unknown> = {};
  if (b.kind === "resident" || b.kind === "org") patch.kind = b.kind;
  if (typeof b.name === "string") patch.name = str(b.name, 120);
  if (typeof b.note === "string") patch.note = str(b.note, 1000);
  if (Array.isArray(b.towns)) patch.towns = b.towns.map((t: unknown) => str(t, 120).toLowerCase()).filter(Boolean).slice(0, 30);
  if (typeof b.replied === "boolean") patch.replied = b.replied;
  if (typeof b.do_not_contact === "boolean") patch.do_not_contact = b.do_not_contact;
  if (typeof b.hidden === "boolean") patch.hidden = b.hidden;
  if (b.contacted_at === null || /^\d{4}-\d\d-\d\d$/.test(b.contacted_at ?? "")) patch.contacted_at = b.contacted_at;
  if (b.id) {
    if (!UUID.test(b.id)) return json({ error: "Bad id" }, 400);
    const r = await db("people?id=eq." + b.id, { method: "PATCH", body: JSON.stringify(patch) });
    return json({ person: r[0] });
  }
  const email = str(b.email, 200).toLowerCase();
  if (!EMAIL.test(email)) return json({ error: "Add a working email address." }, 400);
  const have = await db("people?email=eq." + encodeURIComponent(email));
  if (have.length) return json({ error: "That email is already on the list." }, 409);
  const r = await db("people", { method: "POST", body: JSON.stringify({ ...patch, email, sources: ["added by hand"] }) });
  return json({ person: r[0] });
}

// Every family tree, newest first, with how many people are in it and who started it.
// The link has to be named: trees also point at one person as the "root", and the database refuses to guess between the two.
async function treesList() {
  const trees: any[] = await db("family_trees?select=id,slug,title,surname,owner,owner_name,status,created_at,updated_at,family_people!family_people_tree_fkey(count)&order=created_at.desc&limit=1000");
  const ids = [...new Set(trees.map((t) => t.owner).filter((x) => UUID.test(x ?? "")))];
  const mail: Record<string, string> = {};
  await Promise.all(ids.map(async (id) => {
    const r = await fetch(SB + "/auth/v1/admin/users/" + id, { headers: auth });
    if (r.ok) mail[id] = (await r.json()).email || "";
  }));
  return { trees: trees.map((t) => ({ id: t.id, slug: t.slug, title: t.title, owner_name: t.owner_name, email: mail[t.owner] || "", status: t.status, created_at: t.created_at, updated_at: t.updated_at, people: t.family_people?.[0]?.count ?? 0 })) };
}
// Deletes one row by id. The database removes what hangs off it (links and notes, people in a tree).
const DELETABLE: Record<string, string> = { "tree-del": "family_trees", "book-del": "review_books", "link-del": "review_links", "order-del": "book_orders" };
async function del(a: string, id: string) {
  if (!UUID.test(id ?? "")) return json({ error: "Bad id" }, 400);
  const r = await db(DELETABLE[a] + "?id=eq." + id, { method: "DELETE" });
  if (!r || !r[0]) return json({ error: "Already gone." }, 404);
  // a review copy's PDF goes too
  if (a === "book-del" && /^[0-9a-f-]{36}\.pdf$/.test(r[0].path ?? "")) await fetch(SB + "/storage/v1/object/review/" + r[0].path, { method: "DELETE", headers: auth });
  return json({ ok: true });
}

async function reviewList() {
  const books = await db("review_books?select=*,review_links(id,token,name,expires_at,off,opened_at,approved_at,review_notes(id,page,note,done,created_at))&order=created_at.desc");
  return { books };
}
async function uploadUrl() {
  const path = crypto.randomUUID() + ".pdf";
  const r = await fetch(SB + "/storage/v1/object/upload/sign/review/" + path, { method: "POST", headers: auth });
  if (!r.ok) throw new Error((await r.text()).slice(0, 200));
  return { path, url: SB + "/storage/v1" + (await r.json()).url };
}

// A review link that still works, or null.
async function linkFor(token: unknown) {
  const t = str(token, 80);
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(t)) return null;
  const r = await db("review_links?token=eq." + t + "&select=*,review_books(title,town,path)");
  const l = r[0];
  return l && !l.off && new Date(l.expires_at) > new Date() ? l : null;
}
const safe = (s: string) => s.replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
async function watermarked(l: any): Promise<Response> {
  const f = await fetch(SB + "/storage/v1/object/review/" + l.review_books.path, { headers: auth });
  if (!f.ok) return json({ error: "The file is missing. Please tell us." }, 404);
  const pdf = await PDFDocument.load(await f.arrayBuffer());
  const font = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mark = safe("REVIEW COPY - " + l.name);
  for (const page of pdf.getPages()) {
    const { width, height } = page.getSize();
    const diag = Math.hypot(width, height);
    const size = Math.min(48, (diag * 0.75) / font.widthOfTextAtSize(mark, 1));
    const w = font.widthOfTextAtSize(mark, size), a = Math.atan2(height, width);
    page.drawText(mark, { x: width / 2 - Math.cos(a) * w / 2, y: height / 2 - Math.sin(a) * w / 2, size, font, color: rgb(0.55, 0.1, 0.1), opacity: 0.22, rotate: degrees(a * 180 / Math.PI) });
    page.drawText(safe("Private review copy for " + l.name + ". Please don't share."), { x: 18, y: 10, size: 8, font, color: rgb(0.4, 0.4, 0.4) });
  }
  return new Response(await pdf.save(), { headers: { ...CORS, "Content-Type": "application/pdf", "Cache-Control": "no-store" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let b: any = {}; try { b = await req.json(); } catch { return json({ error: "Body must be JSON" }, 400); }
  const a = str(b.action, 30);
  try {
    if (a.startsWith("review-") && ["review-info", "review-pdf", "review-answer"].includes(a)) {
      const l = await linkFor(b.token);
      if (!l) return json({ error: "This review link has ended. Email towntalesinfo@gmail.com if you still need it." }, 410);
      if (a === "review-info") return json({ name: l.name, title: l.review_books.title, expires_at: l.expires_at, approved: !!l.approved_at });
      if (a === "review-pdf") {
        if (!l.opened_at) await db("review_links?id=eq." + l.id, { method: "PATCH", body: JSON.stringify({ opened_at: new Date().toISOString() }) });
        return await watermarked(l);
      }
      if (b.ok === true) { await db("review_links?id=eq." + l.id, { method: "PATCH", body: JSON.stringify({ approved_at: new Date().toISOString() }) }); return json({ ok: true }); }
      const note = str(b.note, 2000);
      if (!note) return json({ error: "Tell us what's wrong." }, 400);
      if ((await count("review_notes?link_id=eq." + l.id + "&select=*") ?? 0) >= 100) return json({ error: "That's a lot of notes. Please email us the rest." }, 429);
      await db("review_notes", { method: "POST", body: JSON.stringify({ link_id: l.id, page: str(b.page, 20), note }) });
      return json({ ok: true });
    }

    const ak = Deno.env.get("TOWNTALES_ADMIN_KEY");
    if (!ak || req.headers.get("x-admin-key") !== ak) return json({ error: "Bad admin key" }, 401);
    if (a === "today") return json(await today());
    if (a === "orders") return json(await ordersList());
    if (a === "order-done") return await orderDone(b);
    if (a === "people") return json(await peopleList());
    if (a === "person-save") return await peopleSave(b);
    if (a === "book-rights") return json(await rightsList());
    if (a === "book-rights-set") return await rightsSet(b);
    if (a === "books") return json(await reviewList());
    if (a === "trees") return json(await treesList());
    if (a === "matches") {
      const m = await db("memorial_matches?select=*&order=strong.desc,town,family_id&limit=51");
      return json({ matches: m.slice(0, 50), more: m.length > 50 });
    }
    if (a === "match-merge" || a === "match-no") {
      const family = str(b.family, 200), record = str(b.record, 200);
      if (!family || !record) return json({ error: "Which two people?" }, 400);
      if (a === "match-no") {
        await db("memorial_not_same?on_conflict=family_id,record_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ family_id: family, record_id: record }) });
        return json({ ok: true });
      }
      const r = await db("rpc/memorial_merge", { method: "POST", body: JSON.stringify({ p_family: family, p_record: record }) });
      return r && r.ok ? json(r) : json({ error: (r && r.error) || "Couldn't merge those." }, 409);
    }
    if (Object.hasOwn(DELETABLE, a)) return await del(a, b.id);
    if (a === "upload-url") return json(await uploadUrl());
    if (a === "book-add") {
      const title = str(b.title, 200), path = str(b.path, 80);
      if (!title || !/^[0-9a-f-]{36}\.pdf$/.test(path)) return json({ error: "Give the book a name and choose the PDF." }, 400);
      await db("review_books", { method: "POST", body: JSON.stringify({ title, path, town: str(b.town, 120) }) });
      return json({ ok: true });
    }
    if (a === "link-add") {
      const name = str(b.name, 80);
      if (!UUID.test(b.book_id ?? "") || !name) return json({ error: "Who is the link for?" }, 400);
      const token = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
      await db("review_links", { method: "POST", body: JSON.stringify({ book_id: b.book_id, name, token }) });
      return json({ token });
    }
    if (a === "link-off" && UUID.test(b.id ?? "")) { await db("review_links?id=eq." + b.id, { method: "PATCH", body: JSON.stringify({ off: true }) }); return json({ ok: true }); }
    if (a === "note-done" && UUID.test(b.id ?? "")) { await db("review_notes?id=eq." + b.id, { method: "PATCH", body: JSON.stringify({ done: true }) }); return json({ ok: true }); }
    return json({ error: "Unknown action" }, 404);
  } catch (e) {
    console.error(a, String((e as Error).message).slice(0, 300));
    return json({ error: "Something went wrong. Try again in a minute." }, 500);
  }
});
