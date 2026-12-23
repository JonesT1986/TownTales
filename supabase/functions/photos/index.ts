// photos (Nov 26 2026): admin-only review of free Remembrance photos (table memorial_photos).
// POST JSON, header x-admin-key:  {action:"queue"} | {action:"decide", id, ok:true|false}
// Dec 6 2026, "Create this page": free biographies and family connections (table memorial_contributions).
//   {action:"page-queue"} | {action:"page-decide", id, ok:true|false, body?: reviewer-edited text, title?: video title}
//   {action:"honour-photos", id, photos:[{url, caption}]}  Dec 23 2026: which photos (up to 50) an Honour Page keeps, with captions
//   Video links (kind "video") get an oEmbed preview in the queue; approving saves the title and a thumbnail copy.
const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-admin-key, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const rest = (path: string, init: RequestInit = {}) => fetch(SB + "/rest/v1/" + path, { ...init, headers: { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": "application/json", ...(init.headers || {}) } });

// Video links (Dec 6 2026): YouTube / Vimeo oEmbed gives the title and thumbnail, and says whether the video
// can still be played on other sites (401/403/404 = private, removed, or embedding turned off).
type Oembed = { ok: boolean; status?: number; title?: string; thumb?: string; author?: string };
async function oembed(provider: string, vid: string): Promise<Oembed> {
  if (provider !== "youtube" && provider !== "vimeo") return { ok: false };
  const page = provider === "youtube" ? "https://www.youtube.com/watch?v=" + vid : "https://vimeo.com/" + vid;
  const u = provider === "youtube" ? "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent(page)
    : "https://vimeo.com/api/oembed.json?width=640&url=" + encodeURIComponent(page);
  try {
    const r = await fetch(u, { headers: { Referer: "https://www.towntales.ca/" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return { ok: false, status: r.status };
    const j = await r.json();
    return { ok: true, title: String(j.title || "").slice(0, 200), thumb: j.thumbnail_url ? String(j.thumbnail_url) : "", author: String(j.author_name || "").slice(0, 120) };
  } catch { return { ok: false }; }
}
// Copy the thumbnail into our storage, so visitors' browsers don't contact YouTube or Vimeo until they press play.
async function keepThumb(thumb: string, mem: string, id: string): Promise<string | null> {
  if (!/^https:\/\/(i\.ytimg\.com|i\.vimeocdn\.com)\//.test(thumb)) return null;
  try {
    const r = await fetch(thumb, { signal: AbortSignal.timeout(8000) });
    const type = r.headers.get("content-type") || "";
    if (!r.ok || !/^image\/(jpeg|png|webp)/.test(type)) return null;
    const buf = await r.arrayBuffer();
    if (buf.byteLength > 3 * 1024 * 1024) return null;
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    const path = "video/" + (mem.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 120) || "x") + "/" + id + "." + ext;
    const up = await fetch(SB + "/storage/v1/object/honour/" + path, { method: "POST", headers: { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": type.split(";")[0], "x-upsert": "true" }, body: buf });
    return up.ok ? SB + "/storage/v1/object/public/honour/" + path : null;
  } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const ak = Deno.env.get("TOWNTALES_ADMIN_KEY");
  if (!ak || req.headers.get("x-admin-key") !== ak) return json({ error: "Bad admin key" }, 401);
  let b: any = {};
  try { b = await req.json(); } catch { /* empty */ }
  try {
    if (b.action === "queue") {
      const rows = await rest("memorial_photos?status=eq.pending&select=id,memorial_id,town,url,caption,kind,shared_by,relation,email,created_at,memorial:memorials(name,birth_date_label,death_date_label)&order=created_at.asc&limit=200").then((r) => r.json());
      return json({ photos: Array.isArray(rows) ? rows : [] });
    }
    if (b.action === "decide") {
      const id = String(b.id || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Bad id" }, 400);
      const [row] = await rest("memorial_photos?id=eq." + id + "&select=memorial_id,status").then((r) => r.json());
      if (!row) return json({ error: "Not found" }, 404);
      if (b.ok) {
        const [has] = await rest("memorial_photos?memorial_id=eq." + encodeURIComponent(row.memorial_id) + "&status=eq.published&select=id").then((r) => r.json());
        if (has) return json({ error: "This person already has a published photo. Reject this one, or remove the other first." }, 409);
      }
      const r = await rest("memorial_photos?id=eq." + id, { method: "PATCH", body: JSON.stringify({ status: b.ok ? "published" : "rejected", reviewed_at: new Date().toISOString() }) });
      return r.ok ? json({ ok: true }) : json({ error: "Couldn't save: " + (await r.text()).slice(0, 200) }, 500);
    }
    if (b.action === "honour-photos") {
      const id = String(b.id || "");
      if (!/^hp_[a-f0-9]{24}$/.test(id) || !Array.isArray(b.photos)) return json({ error: "Bad request" }, 400);
      const [row] = await rest("honour_pages?id=eq." + id + "&select=photos").then((r) => r.json());
      if (!row) return json({ error: "Not found" }, 404);
      const own = new Set((Array.isArray(row.photos) ? row.photos : []).map((p: any) => p && p.url)); // only photos already on this page
      const photos = b.photos.filter((p: any) => p && own.has(p.url)).slice(0, 50).map((p: any) => ({ url: p.url, caption: String(p.caption || "").trim().slice(0, 200) || null }));
      const r = await rest("honour_pages?id=eq." + id, { method: "PATCH", body: JSON.stringify({ photos }) });
      return r.ok ? json({ ok: true, count: photos.length }) : json({ error: "Couldn't save the photos: " + (await r.text()).slice(0, 200) }, 500);
    }
    if (b.action === "page-queue") {
      const rows = await rest("memorial_contributions?status=eq.pending&select=id,memorial_id,town,kind,body,video_provider,video_id,contributor_name,contributor_email,relationship,source,batch_code,created_at,memorial:memorials(name,birth_date_label,death_date_label)&order=created_at.asc&limit=200").then((r) => r.json());
      const items = Array.isArray(rows) ? rows : [];
      await Promise.all(items.filter((x: any) => x.kind === "video" && x.video_id).slice(0, 40).map(async (x: any) => { x.preview = await oembed(x.video_provider, x.video_id); }));
      return json({ items });
    }
    if (b.action === "page-decide") {
      const id = String(b.id || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "Bad id" }, 400);
      let vt: string | null = null, thumb: string | null = null;
      if (b.ok) {
        const [row] = await rest("memorial_contributions?id=eq." + id + "&select=kind,memorial_id,video_provider,video_id").then((r) => r.json());
        if (!row) return json({ error: "Not found" }, 404);
        if (row.kind === "video") {
          vt = typeof b.title === "string" ? b.title.trim().slice(0, 200) : "";
          if (row.video_provider !== "link") {
            const o = await oembed(row.video_provider, row.video_id);
            if (!o.ok) return json({ error: o.status ? "That video is private or removed, or its owner doesn't allow it to play on other sites (" + o.status + "). Decline it." : "Couldn't reach " + (row.video_provider === "vimeo" ? "Vimeo" : "YouTube") + " to check the video. Try again in a minute." }, 409);
            vt = vt || o.title || null;
            thumb = o.thumb ? await keepThumb(o.thumb, row.memorial_id, id) : null;
          }
        }
      }
      const r = await rest("rpc/memorial_contribution_decide", { method: "POST", body: JSON.stringify({ p_id: id, p_ok: !!b.ok, p_body: b.ok && typeof b.body === "string" ? b.body : null, p_video_title: vt || null, p_video_thumb: thumb }) });
      const out = await r.json().catch(() => null);
      if (!r.ok || !out || !out.ok) return json({ error: (out && (out.error || out.message)) || "Couldn't save." }, 500);
      return json({ ok: true, status: out.status });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); }
});
