// found-photos (Dec 28 2026): photos Muse found, waiting for approval (table found_photos). Admin only, header x-admin-key.
// POST {action:"list"} | {action:"decide", id, ok, credit, license, main_street}. Deploy with JWT checks off. Sends no email.
// deno-lint-ignore-file no-explicit-any
const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-admin-key, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const auth = { apikey: SK, Authorization: "Bearer " + SK };
async function db(path: string, init: RequestInit = {}): Promise<any> {
  const r = await fetch(SB + "/rest/v1/" + path, { ...init, headers: { ...auth, "Content-Type": "application/json", ...(init.headers || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(t.slice(0, 300));
  return t ? JSON.parse(t) : null;
}

async function list() {
  const all: any[] = await db("found_photos?status=eq.pending&select=id,town,image_url,credit,license,created_at,item:items(title,date_label,source,source_url,image_url)&order=created_at&limit=500");
  const rows = all.slice(0, 60), slugs = [...new Set(rows.map((r) => r.town))].map((s) => '"' + s + '"').join(",");
  if (!slugs) return { photos: [], total: 0 };
  const [towns, goals] = await Promise.all([
    db("towns?slug=in.(" + encodeURIComponent(slugs) + ")&select=slug,name,prov"),
    db("town_goals?town=in.(" + encodeURIComponent(slugs) + ")&main_street_url=not.is.null&select=town"),
  ]);
  return { total: all.length, photos: rows.map((r) => {
    const t = towns.find((x: any) => x.slug === r.town);
    return { ...r, town_name: t ? t.name + ", " + t.prov : r.town, has_main: goals.some((g: any) => g.town === r.town) };
  }) };
}

// Keep our own copy, so the photo doesn't vanish when the other site changes. Falls back to the original https link.
async function keep(url: string, id: string): Promise<{ url: string; copied: boolean } | { error: string }> {
  let why = "";
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "User-Agent": "TownTales/1.0 (https://www.towntales.ca; towntalesinfo@gmail.com)", Accept: "image/*" } });
    const type = (r.headers.get("content-type") || "").split(";")[0].toLowerCase();
    if (r.ok && !type.startsWith("image/")) return { error: "That link opens a web page, not a picture. Decline it, and ask Muse for the picture's own link." };
    const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as Record<string, string>)[type];
    if (r.ok && ext) {
      const buf = await r.arrayBuffer();
      if (buf.byteLength <= 25 * 1024 * 1024) {
        const path = "found/" + id + "." + ext;
        const up = await fetch(SB + "/storage/v1/object/large-uploads/" + path, { method: "POST", headers: { ...auth, "Content-Type": type, "x-upsert": "true" }, body: buf });
        if (up.ok) return { url: SB + "/storage/v1/object/public/large-uploads/" + path, copied: true };
        why = "storage " + up.status;
      } else why = "too large";
    } else why = r.ok ? type : "status " + r.status;
  } catch (e) { why = String((e as Error).message).slice(0, 80); }
  console.log("photo not copied", id, why);
  return /^https:\/\//i.test(url) ? { url, copied: false } : { error: "We couldn't copy that picture, and its link isn't secure enough to show on the site." };
}

async function decide(b: any) {
  if (!UUID.test(b.id ?? "")) return json({ error: "Which photo?" }, 400);
  const ok = b.ok === true, credit = str(b.credit, 300);
  let kept = { url: "", copied: true };
  if (ok) {
    if (!credit) return json({ error: "Add who the photo is from first." }, 400);
    const [row] = await db("found_photos?id=eq." + b.id + "&status=eq.pending&select=image_url");
    if (!row) return json({ error: "That photo was already decided." }, 409);
    const k = await keep(row.image_url, b.id);
    if ("error" in k) return json({ error: k.error }, 409);
    kept = k;
  }
  const r = await db("rpc/found_photo_decide", { method: "POST", body: JSON.stringify({ p_id: b.id, p_ok: ok, p_url: kept.url, p_credit: credit, p_license: str(b.license, 200), p_main: b.main_street === true }) });
  return r && r.ok ? json({ ...r, copied: kept.copied }) : json({ error: (r && r.error) || "Couldn't save that." }, 409);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const ak = Deno.env.get("TOWNTALES_ADMIN_KEY");
  if (!ak || req.headers.get("x-admin-key") !== ak) return json({ error: "Bad admin key" }, 401);
  let b: any = {}; try { b = await req.json(); } catch { return json({ error: "Body must be JSON" }, 400); }
  try {
    if (b.action === "list") return json(await list());
    if (b.action === "decide") return await decide(b);
    return json({ error: "Unknown action" }, 404);
  } catch (e) {
    console.error("found-photos", String((e as Error).message).slice(0, 300));
    return json({ error: "Something went wrong. Try again in a minute." }, 500);
  }
});
