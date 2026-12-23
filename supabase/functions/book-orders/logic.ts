// book-orders (Dec 14 2026): records PAID book orders from Stripe so they show on the admin Orders tab.
// It writes one row per paid checkout, then emails the buyer a confirmation and sends Travis a short notice (once per new order). It prints nothing.
// deno-lint-ignore-file no-explicit-any
import { adminMail, confirmationMail, photoPackMail, photoPackNotice, sendMail } from "./mail.ts";

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
function safeEq(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
// Stripe signs "<timestamp>.<raw body>" with HMAC-SHA256. Header: "t=…,v1=…[,v1=…]".
export async function stripeVerified(raw: string, header: string | null, secret: string, nowMs = Date.now()) {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find((p) => p[0] === "t")?.[1];
  const sigs = parts.filter((p) => p[0] === "v1").map((p) => p[1]);
  if (!t || !sigs.length) return false;
  if (Math.abs(nowMs / 1000 - Number(t)) > 600) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${raw}`)));
  return sigs.some((s) => safeEq(s, want));
}

const str = (v: unknown, max = 300) => (v == null ? "" : String(v)).slice(0, max);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const addr = (a: any) => a ? { line1: str(a.line1), line2: str(a.line2), city: str(a.city), province: str(a.state), postal: str(a.postal_code), country: str(a.country, 10) } : null;

// Turns a paid Stripe Checkout Session (plus our saved "accept" row, if any) into one order row.
export function orderRow(s: any, accept: any | null) {
  const md = s.metadata ?? {};
  const ship = s.collected_information?.shipping_details ?? s.shipping_details ?? null;
  const cust = s.customer_details ?? {};
  const edition = str(md.edition, 30) || null;
  // Orders made on the older one-book checkout can buy several copies; work the count out from the price.
  let copies = Number(md.copies) || 1;
  const unit = Number(md.price_cents);
  if (!md.copies && unit > 0 && Number.isFinite(s.amount_subtotal)) copies = Math.max(1, Math.round(s.amount_subtotal / unit));
  // "Hardcover with notes pages": the book was short, so the buyer chose lined Notes and Memories pages to reach the printer's minimum.
  const np = Math.floor(Number(md.notes_pages));
  const notes = Number.isFinite(np) && np >= 1 && np <= 200 ? np : 0;
  const colour = md.colour === "1" && edition !== "digital"; // colour interior add-on (printed books only)
  const emails = accept && Array.isArray(accept.digital_emails) && accept.digital_emails.length ? accept.digital_emails : null;
  return {
    stripe_session_id: str(s.id, 200),
    accept_id: accept ? accept.id : null,
    town: str(accept?.town || md.town, 120) || null,
    edition,
    pages: Number(accept?.pages ?? md.pages) || null,
    copies: edition === "digital" && emails ? emails.length : copies,
    buyer_name: str(accept?.name || ship?.name || cust.name, 200) || null,
    email: str(cust.email || accept?.email, 200) || null,
    phone: str(cust.phone, 60) || null,
    ship: ship ? { name: str(ship.name, 200), ...addr(ship.address) } : null,
    addons: notes || colour ? { ...(accept?.addons ?? {}), ...(notes ? { notes_pages: notes } : {}), ...(colour ? { colour: true } : {}) } : (accept?.addons ?? null),
    send_to: emails,
    amount_cents: Number.isFinite(s.amount_total) ? s.amount_total : null,
    currency: str(s.currency, 10) || null,
  };
}

export type Env = { secret: string; sb: string; key: string; mail?: { key: string; from: string; adminTo: string } };

export async function handle(req: Request, env: Env, fetchFn: typeof fetch = fetch, nowMs = Date.now()): Promise<{ status: number; body: any }> {
  if (req.method !== "POST") return { status: 405, body: { error: "POST only" } };
  if (!env.secret) return { status: 503, body: { error: "Webhook not configured" } };
  const raw = await req.text();
  if (!(await stripeVerified(raw, req.headers.get("stripe-signature"), env.secret, nowMs))) return { status: 400, body: { error: "Bad signature" } };
  let ev: any; try { ev = JSON.parse(raw); } catch { return { status: 400, body: { error: "Bad JSON" } }; }
  if (ev.type !== "checkout.session.completed" && ev.type !== "checkout.session.async_payment_succeeded") return { status: 200, body: { ok: true, ignored: ev.type } };
  const s = ev.data?.object ?? {};
  if (/^famphotos_/.test(str(s.client_reference_id, 220))) return await photoPack(s, env, fetchFn);
  if (!/^book_/.test(str(s.client_reference_id, 220))) return { status: 200, body: { ok: true, ignored: "not a book order" } };
  if (s.payment_status !== "paid") return { status: 200, body: { ok: true, waiting: s.payment_status } };
  const h = { apikey: env.key, Authorization: "Bearer " + env.key, "Content-Type": "application/json" };
  let accept: any = null;
  const aid = str(s.metadata?.accept, 60);
  if (UUID.test(aid)) {
    const r = await fetchFn(`${env.sb}/rest/v1/book_accepts?id=eq.${aid}&select=id,town,name,email,pages,addons,digital_emails`, { headers: h });
    if (r.ok) accept = (await r.json())[0] ?? null;
  }
  const row = orderRow(s, accept);
  // One row per Stripe session: Stripe may send the same event twice, and a second copy must change nothing.
  // return=representation gives back the row only when it is NEW, so emails go out once per order.
  const w = await fetchFn(`${env.sb}/rest/v1/book_orders?on_conflict=stripe_session_id`, {
    method: "POST", headers: { ...h, Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(row),
  });
  if (!w.ok) { console.error("book-orders write", (await w.text()).slice(0, 300)); return { status: 500, body: { error: "Could not save" } }; }
  const made = (await w.json().catch(() => []))[0];
  // The order is already saved, so an email problem must never make Stripe retry or lose the order.
  if (made && env.mail && env.mail.key) {
    try { await emails(made, env, fetchFn, h); } catch (e) { console.error("book-orders email", String((e as Error).message).slice(0, 300)); }
  }
  return { status: 200, body: { ok: true, recorded: row.stripe_session_id, new: !!made } };
}

// Family photo pack (Dec 23 2026): 25 more family photos on one tree. The pack row is what raises the limit, so it is written first.
// A finished row also goes in book_orders so the sale shows on the admin Orders tab (nothing to print or send).
async function photoPack(s: any, env: Env, fetchFn: typeof fetch): Promise<{ status: number; body: any }> {
  if (s.payment_status !== "paid") return { status: 200, body: { ok: true, waiting: s.payment_status } };
  const h = { apikey: env.key, Authorization: "Bearer " + env.key, "Content-Type": "application/json" };
  const tree = str(s.metadata?.tree, 60);
  if (!UUID.test(tree)) { console.error("photo pack without a tree", str(s.id, 200)); return { status: 200, body: { ok: true, ignored: "no tree" } }; }
  const n = Math.floor(Number(s.metadata?.photos)), photos = n >= 1 && n <= 500 ? n : 25;
  const tr = await fetchFn(`${env.sb}/rest/v1/family_trees?id=eq.${tree}&select=id,slug,title`, { headers: h });
  if (!tr.ok) return { status: 500, body: { error: "Could not read the tree" } };
  const t = (await tr.json())[0] ?? null; // deleted while paying: keep the payment on record so it can be refunded
  const money = { amount_cents: Number.isFinite(s.amount_total) ? s.amount_total : null, currency: str(s.currency, 10) || null };
  const email = str(s.customer_details?.email, 200) || null, sid = str(s.id, 200);
  const once = { ...h, Prefer: "resolution=ignore-duplicates,return=representation" };
  const w = await fetchFn(`${env.sb}/rest/v1/family_photo_packs?on_conflict=stripe_session_id`, { method: "POST", headers: once, body: JSON.stringify({ stripe_session_id: sid, tree: t ? t.id : null, photos, email, ...money }) });
  if (!w.ok) { console.error("photo pack write", (await w.text()).slice(0, 300)); return { status: 500, body: { error: "Could not save" } }; }
  const now = new Date().toISOString();
  const o = await fetchFn(`${env.sb}/rest/v1/book_orders?on_conflict=stripe_session_id`, { method: "POST", headers: once, body: JSON.stringify({
    stripe_session_id: sid, edition: "photos", copies: 1, buyer_name: str(s.customer_details?.name, 200) || null, email, addons: { tree }, ...money,
    done_at: t ? now : null, note: t ? `${photos} more family photos for "${t.title}". Added by itself, nothing to do.` : "The tree was deleted before the payment went through. Refund this in Stripe.",
  }) });
  if (!o.ok) { console.error("photo pack order row", (await o.text()).slice(0, 300)); return { status: 500, body: { error: "Could not save" } }; } // Stripe tries again; the pack is not added twice
  const made = (await o.json().catch(() => []))[0]; // new only once, so emails go out once
  if (made && env.mail && env.mail.key) {
    const cfg = { key: env.mail.key, from: env.mail.from };
    try {
      if (email && t) { await sendMail(cfg, email, photoPackMail(t, photos, made), fetchFn); await fetchFn(`${env.sb}/rest/v1/book_orders?id=eq.${made.id}`, { method: "PATCH", headers: h, body: JSON.stringify({ confirm_sent_at: now }) }); }
      if (env.mail.adminTo) await sendMail(cfg, env.mail.adminTo, photoPackNotice(t, photos, made), fetchFn);
    } catch (e) { console.error("photo pack email", String((e as Error).message).slice(0, 300)); }
  }
  return { status: 200, body: { ok: true, recorded: sid, photos } };
}

async function emails(o: any, env: Env, fetchFn: typeof fetch, h: Record<string, string>) {
  const mail = env.mail!;
  const get = async (path: string) => { const r = await fetchFn(`${env.sb}/rest/v1/${path}`, { headers: h }); return r.ok ? await r.json() : []; };
  const townName = o.town ? ((await get(`towns?slug=eq.${encodeURIComponent(o.town)}&select=name`))[0]?.name ?? o.town) : "your town";
  const treeId = str(o.addons?.tree, 60);
  const treeTitle = /^[\w-]{1,60}$/.test(treeId) ? ((await get(`family_trees?id=eq.${treeId}&select=title`))[0]?.title ?? null) : null;
  const cfg = { key: mail.key, from: mail.from };
  let sent = false;
  if (o.email) { await sendMail(cfg, o.email, confirmationMail(o, townName, treeTitle), fetchFn); sent = true; }
  if (sent) await fetchFn(`${env.sb}/rest/v1/book_orders?id=eq.${o.id}`, { method: "PATCH", headers: h, body: JSON.stringify({ confirm_sent_at: new Date().toISOString() }) });
  if (mail.adminTo) await sendMail(cfg, mail.adminTo, adminMail(o, townName), fetchFn);
}
