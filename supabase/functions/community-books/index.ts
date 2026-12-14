// TownTales "community-books" admin function (deploy with JWT checks off). Every route needs x-admin-key.
//   /community-books/list  all listings with author contact and cover preview
//   /community-books/save  edit, publish or hide one listing
//   /community-books/trash delete one listing for good (cover and contact too)
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-admin-key, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const opt = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max) || null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const ak = Deno.env.get("TOWNTALES_ADMIN_KEY");
  if (!ak || req.headers.get("x-admin-key") !== ak) return json({ error: "Bad admin key" }, 401);
  const action = new URL(req.url).pathname.split("/").filter(Boolean).pop();
  let body: any = {};
  try { body = await req.json(); } catch { return json({ error: "Body must be JSON" }, 400); }

  if (action === "list") {
    const { data, error } = await db.from("community_books").select("*, contact:community_book_contacts(email,phone,rights,admin_note)")
      .order("created_at", { ascending: false }).limit(300);
    if (error) return json({ error: error.message }, 500);
    const books = [];
    for (const r of data ?? []) {
      let preview = r.cover_url;
      if (!preview && r.cover_path) preview = (await db.storage.from("community-covers-pending").createSignedUrl(r.cover_path, 3600)).data?.signedUrl ?? null;
      books.push({ ...r, preview, contact: Array.isArray(r.contact) ? r.contact[0] : r.contact });
    }
    return json({ books });
  }

  if (action === "trash") {
    const id = String(body.id ?? "");
    const { data: book } = await db.from("community_books").select("id,cover_path").eq("id", id).maybeSingle();
    if (!book) return json({ error: "Listing not found" }, 404);
    if (book.cover_path) {
      await db.storage.from("community-covers-pending").remove([book.cover_path]);
      await db.storage.from("community-covers").remove([book.cover_path]);
    }
    const c = await db.from("community_book_contacts").delete().eq("book_id", id);
    if (c.error) return json({ error: c.error.message }, 500);
    const d = await db.from("community_books").delete().eq("id", id);
    return d.error ? json({ error: d.error.message }, 500) : json({ ok: true });
  }

  if (action === "save") {
    const id = String(body.id ?? "");
    const { data: book } = await db.from("community_books").select("*").eq("id", id).maybeSingle();
    if (!book) return json({ error: "Listing not found" }, 404);
    const status = ["pending", "published", "hidden"].includes(body.status) ? body.status : book.status;
    const buy = opt(body.buy_url, 300);
    if (buy && !/^https:\/\/buy\.stripe\.com\/[A-Za-z0-9_]+$/.test(buy)) return json({ error: "The payment link should start with https://buy.stripe.com/" }, 400);
    const town = opt(body.town, 140);
    if (town) {
      const { data } = await db.from("towns").select("slug").eq("slug", town).maybeSingle();
      if (!data) return json({ error: `No town with the address "${town}". It looks like wapella-sk.` }, 400);
    }
    const price = Math.round(Number(body.price) * 100);
    if (!(price >= 100 && price <= 100000)) return json({ error: "Price must be between $1 and $1,000." }, 400);
    const title = opt(body.title, 200), description = opt(body.description, 2000);
    if (!title || !description) return json({ error: "Title and description are required." }, 400);
    const patch: any = { status, buy_url: buy, town, price_cents: price, title, description };
    let warning = "";
    if (status === "published" && !book.cover_url && book.cover_path) {
      const dl = await db.storage.from("community-covers-pending").download(book.cover_path);
      if (dl.data) {
        const up = await db.storage.from("community-covers").upload(book.cover_path, dl.data, { upsert: true, contentType: dl.data.type });
        if (up.error) return json({ error: up.error.message }, 500);
        patch.cover_url = db.storage.from("community-covers").getPublicUrl(book.cover_path).data.publicUrl;
      } else warning = "No cover picture arrived, so it is listed without one.";
    }
    const u = await db.from("community_books").update(patch).eq("id", id);
    if (u.error) return json({ error: u.error.message }, 500);
    const n = await db.from("community_book_contacts").update({ admin_note: opt(body.admin_note, 2000) }).eq("book_id", id);
    return n.error ? json({ error: n.error.message }, 500) : json({ ok: true, status, warning });
  }
  return json({ error: "Unknown action" }, 404);
});
