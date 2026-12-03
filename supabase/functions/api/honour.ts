// Honour Pages (Nov 21 2026)
//   stripe-webhook   → public, verified with STRIPE_WEBHOOK_SECRET. checkout.session.completed with an 'hp_' client_reference_id marks it paid.
//   honour-queue     → admin: drafts waiting for payment + paid ones waiting for review, with purchaser details
//   honour-moderate  → admin: publish | comp (publish free) | mark-paid | decline, optional edits to story / placed_by / photos
// deno-lint-ignore-file no-explicit-any

import { sendMail, editUrl, honourPaidMail, honourLiveMail, editApprovedMail, SITE } from "./mail.ts";

type Ctx = { db: any; json: (b: unknown, s?: number) => Response };

const str = (v: unknown, max = 20000) => (v == null ? "" : String(v)).slice(0, max);
const opt = (v: unknown, max: number) => { const s = str(v, max).trim(); return s ? s : null; };
const PHOTO_RE = /^https:\/\/zpqwrzsgpwwjrlbnfynn\.supabase\.co\/storage\/v1\/object\/public\/honour\//;

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
function safeEq(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Stripe signs "<timestamp>.<raw body>" with HMAC-SHA256. Header: "t=…,v1=…[,v1=…]".
async function stripeVerified(raw: string, header: string | null, secret: string) {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find((p) => p[0] === "t")?.[1];
  const sigs = parts.filter((p) => p[0] === "v1").map((p) => p[1]);
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 600) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${raw}`)));
  return sigs.some((s) => safeEq(s, want));
}

export async function stripeWebhook({ db, json }: Ctx, req: Request) {
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!secret) return json({ error: "Webhook not configured" }, 503);
  const raw = await req.text();
  if (!(await stripeVerified(raw, req.headers.get("stripe-signature"), secret))) return json({ error: "Bad signature" }, 400);
  let ev: any; try { ev = JSON.parse(raw); } catch { return json({ error: "Bad JSON" }, 400); }
  if (ev.type !== "checkout.session.completed" && ev.type !== "checkout.session.async_payment_succeeded") return json({ ok: true, ignored: ev.type });
  const s = ev.data?.object ?? {};
  const ref = str(s.client_reference_id, 60);
  const amount = Number.isFinite(s.amount_total) ? s.amount_total : null;
  // Video add-on bought later: reference is 'hv_' + the Honour Page's 24 hex.
  if (/^hv_[a-f0-9]{24}$/.test(ref)) {
    if (s.payment_status !== "paid") return json({ ok: true, waiting: s.payment_status });
    const hid = "hp_" + ref.slice(3);
    await db.from("honour_orders").update({ video_session_id: str(s.id, 200), video_amount_cents: amount }).eq("honour_id", hid);
    const { error } = await db.from("honour_pages").update({ video_state: "paid" }).eq("id", hid).eq("video_state", "awaiting_payment");
    return error ? json({ error: error.message }, 500) : json({ ok: true, video_paid: hid });
  }
  if (!/^hp_[a-f0-9]{24}$/.test(ref)) return json({ ok: true, ignored: "not an honour page" });
  if (s.payment_status !== "paid") return json({ ok: true, waiting: s.payment_status });
  await db.from("honour_orders").update({
    stripe_session_id: str(s.id, 200), amount_cents: amount, currency: str(s.currency, 10) || null,
  }).eq("honour_id", ref);
  // Only move drafts forward: never undo a publish or a decline.
  const { data: moved, error } = await db.from("honour_pages").update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", ref).eq("status", "awaiting_payment").select("id");
  // Bundle includes the video: mark it paid too (column exists once the Dec 3 migration is applied; ignore if not).
  await db.from("honour_pages").update({ video_state: "paid" }).eq("id", ref).eq("tier", "bundle").eq("video_state", "awaiting_payment");
  if (!error && moved?.length) await mailHonour(db, ref, "paid");   // once: only when it really moved forward
  return error ? json({ error: error.message }, 500) : json({ ok: true, paid: ref });
}

// Look up who to write to and send the right email. Never throws: a mail problem must not undo a payment or a publish.
async function mailHonour(db: any, id: string, kind: "paid" | "live" | "edit-live") {
  try {
    const { data: h } = await db.from("honour_pages").select("id,town,memorial_id,tier").eq("id", id).single();
    const { data: o } = await db.from("honour_orders").select("purchaser_name,purchaser_email,edit_key").eq("honour_id", id).single();
    const { data: m } = await db.from("memorials").select("name").eq("id", h?.memorial_id).single();
    if (!h || !o?.purchaser_email || !o.edit_key) return;
    const person = m?.name ?? "your family member";
    const page = `${SITE}/${h.town}/remembrance/${encodeURIComponent(h.memorial_id)}`;
    const edit = editUrl(id, o.edit_key);
    const cert = h.tier === "full" || h.tier === "bundle" || !h.tier ? page + "?certificate=1" : null;
    const mail = kind === "paid" ? honourPaidMail(o.purchaser_name, person, edit)
      : kind === "live" ? honourLiveMail(o.purchaser_name, person, page, cert, edit)
      : editApprovedMail(o.purchaser_name, `${person}'s Honour Page`, page);
    await sendMail(o.purchaser_email, mail.subject, mail.html, mail.text);
  } catch (e) { console.error("honour mail failed", id, (e as Error).message); }
}

export async function honourQueue({ db, json }: Ctx, body: any) {
  const statuses = body?.all ? ["awaiting_payment", "paid"] : ["paid"];
  const sel = "*, order:honour_orders(*), memorial:memorials(id,name,maiden_name,birth_date_label,death_date_label,status,town)";
  // Edits waiting for approval (pending_edits table from the Dec 5 migration; ignored if it isn't there yet).
  const pend = new Map<string, any>();
  { const { data } = await db.from("pending_edits").select("target_id,data").eq("kind", "honour"); for (const r of data ?? []) pend.set(r.target_id, r.data); }
  const pendIds = [...pend.keys()];
  // Also show published pages whose video has been paid for and still needs the video attached (Dec 3 migration; falls back without it).
  const clauses = [`status.in.(${statuses.join(",")})`, `and(status.eq.published,video_state.eq.paid)`];
  if (pendIds.length) clauses.push(`id.in.(${pendIds.join(",")})`);
  let { data, error } = await db.from("honour_pages").select(sel).or(clauses.join(",")).order("created_at").limit(200);
  if (error) {
    ({ data, error } = await db.from("honour_pages").select(sel).in("status", statuses).order("created_at").limit(200));
  }
  if (error) return json({ error: error.message }, 500);
  const rows = (data ?? []).map((h: any) => {
    const order = Array.isArray(h.order) ? h.order[0] : h.order;
    if (order) delete order.edit_key;                 // the secret never leaves the server
    return { ...h, order, pending: pend.get(h.id) ?? null };
  });
  return json({ honour: rows });
}

export async function honourModerate({ db, json }: Ctx, body: any) {
  const id = str(body.id, 60);
  const act = str(body.action, 20);
  const { data: cur, error: e1 } = await db.from("honour_pages").select("*, memorial:memorials(status)").eq("id", id).single();
  if (e1 || !cur) return json({ error: e1?.message ?? "Not found" }, 404);
  const patch: any = {};
  const p = body.patch ?? {};
  if ("story" in p) patch.story = opt(p.story, 6000);
  if ("placed_by" in p) patch.placed_by = opt(p.placed_by, 200);
  if (Array.isArray(p.photos)) {
    patch.photos = p.photos.filter((x: any) => PHOTO_RE.test(str(x?.url, 500))).slice(0, 6)
      .map((x: any) => ({ url: str(x.url, 500), caption: opt(x.caption, 200) }));
  }
  if ("video_uid" in p) {
    const uid = str(p.video_uid, 80).trim();
    if (uid && !/^[a-f0-9]{32}$/.test(uid)) return json({ error: "The video id should be the 32-character id from Cloudflare Stream." }, 400);
    patch.video_uid = uid || null;
    if (uid) patch.video_state = "ready";
    else if (cur.video_state === "ready") patch.video_state = "paid";
  }
  const now = new Date().toISOString();
  if (act === "approve-edit" || act === "reject-edit") {
    const { data: pe } = await db.from("pending_edits").select("data").eq("target_id", id).maybeSingle();
    if (!pe) return json({ error: "There is no edit waiting for this page." }, 400);
    if (act === "approve-edit") {
      // Use what the reviewer sees in the card (their own tweaks win), else the family's edit as submitted.
      const d = pe.data ?? {};
      if (!("story" in patch)) patch.story = opt(d.story, 6000);
      if (!("placed_by" in patch)) patch.placed_by = opt(d.placed_by, 200);
      if (!patch.photos && Array.isArray(d.photos)) patch.photos = d.photos.filter((x: any) => PHOTO_RE.test(str(x?.url, 500))).slice(0, 6).map((x: any) => ({ url: str(x.url, 500), caption: opt(x.caption, 200) }));
      const { error } = await db.from("honour_pages").update(patch).eq("id", id);
      if (error) return json({ error: error.message }, 500);
    }
    await db.from("pending_edits").delete().eq("target_id", id);
    if (act === "approve-edit") await mailHonour(db, id, "edit-live");
    return json({ ok: true, status: cur.status, edit: act === "approve-edit" ? "approved" : "rejected" });
  }
  if (act === "decline") patch.status = "declined";
  else if (act === "mark-paid") { if (cur.status !== "awaiting_payment") return json({ error: "Only drafts waiting for payment can be marked paid." }, 400); patch.status = "paid"; patch.paid_at = now; }
  else if (act === "publish" || act === "comp") {
    if (act === "publish" && cur.status !== "paid") return json({ error: "Not paid yet. Use 'Mark paid' if they paid another way, or 'Publish free'." }, 400);
    const mstatus = Array.isArray(cur.memorial) ? cur.memorial[0]?.status : cur.memorial?.status;
    if (mstatus !== "published") return json({ error: "Publish the person's remembrance record first (Remembrance queue above)." }, 400);
    const story = "story" in patch ? patch.story : cur.story, photos = patch.photos ?? cur.photos ?? [];
    if (!story && !photos.length) return json({ error: "Nothing to show: add a story or keep at least one photo." }, 400);
    patch.status = "published"; patch.published_at = now;
    if (act === "comp") patch.comped = true;
  } else if (act !== "save") return json({ error: "action must be publish, comp, mark-paid, decline or save" }, 400);
  // A direct "save" on a page that has an edit waiting replaces it (the reviewer's version wins).
  if (act === "save" && cur.status === "published") await db.from("pending_edits").delete().eq("target_id", id);
  const { error } = await db.from("honour_pages").update(patch).eq("id", id);
  if (!error && patch.status === "published" && cur.status !== "published") await mailHonour(db, id, "live");
  if (error) return json({ error: /honour_pages_one_published/.test(error.message) ? "This person already has a published Honour Page." : error.message }, 500);
  return json({ ok: true, status: patch.status ?? cur.status });
}
