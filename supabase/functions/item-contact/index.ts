// item-contact (Dec 8 2026): a visitor sends a message to whoever shared an archive item, if that person ticked "OK to contact me".
// POST JSON {item, name, email, message, hp, secs}. Public, guarded: honeypot, minimum time on form, link limit, and rate limits.
// The sharer's address is never returned. The message goes by email from TownTales; replying goes straight to the visitor (reply_to).
// deno-lint-ignore-file no-explicit-any
const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://www.towntales.ca";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const H = { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": "application/json" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);

async function count(path: string): Promise<number> {
  const r = await fetch(SB + "/rest/v1/" + path, { method: "HEAD", headers: { ...H, Prefer: "count=exact" } });
  const m = (r.headers.get("content-range") || "").match(/\/(\d+)$/);
  return m ? +m[1] : 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: "Body must be JSON" }, 400); }
  // Bots: a filled hidden box, or a form sent within 3 seconds. Pretend it worked.
  if (b.hp || (Number.isFinite(b.secs) && b.secs < 3)) return json({ ok: true });
  const item = String(b.item ?? ""), name = clean(b.name, 80), email = clean(b.email, 200).toLowerCase(), message = clean(b.message, 1500);
  if (!UUID.test(item)) return json({ error: "That item wasn't found." }, 400);
  if (name.length < 2) return json({ error: "Please add your name." }, 400);
  if (!EMAIL.test(email)) return json({ error: "That email doesn't look right." }, 400);
  if (message.length < 5) return json({ error: "Write a short message first." }, 400);
  if ((message.match(/https?:\/\//gi) || []).length > 1) return json({ error: "Please keep it to one link at most." }, 400);

  const ir = await fetch(SB + "/rest/v1/items?id=eq." + item + "&status=eq.published&contact_ok=eq.true&origin=eq.community&select=id,title,town,contributor,contact_email", { headers: H });
  const rows = ir.ok ? await ir.json() : [];
  const it = rows[0];
  if (!it || !EMAIL.test(String(it.contact_email || ""))) return json({ error: "This person isn't taking messages." }, 404);

  const ip = (req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim().slice(0, 64);
  const day = new Date(Date.now() - 86400_000).toISOString(), hour = new Date(Date.now() - 3600_000).toISOString();
  const [perEmail, perIp, perItem, repeat] = await Promise.all([
    count("item_contact_log?select=id&from_email=eq." + encodeURIComponent(email) + "&created_at=gte." + day),
    count("item_contact_log?select=id&ip=eq." + encodeURIComponent(ip) + "&created_at=gte." + day),
    count("item_contact_log?select=id&item_id=eq." + item + "&created_at=gte." + day),
    count("item_contact_log?select=id&item_id=eq." + item + "&from_email=eq." + encodeURIComponent(email) + "&created_at=gte." + hour),
  ]);
  if (repeat >= 1) return json({ error: "You already sent a message about this a moment ago. Please wait for a reply." }, 429);
  if (perEmail >= 3 || perIp >= 8 || perItem >= 5) return json({ error: "Too many messages today. Please try again tomorrow." }, 429);

  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return json({ error: "Messages aren't switched on yet." }, 503);
  const first = clean(it.contributor, 80).split(/\s+/)[0] || "there";
  const link = SITE + "/" + encodeURIComponent(it.town || "") + "#i-" + it.id;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1E2930;max-width:560px;line-height:1.5">
<p>Hi ${esc(first)},</p>
<p><b>${esc(name)}</b> saw <a href="${esc(link)}">${esc(it.title)}</a> on TownTales and sent you a message:</p>
<blockquote style="margin:14px 0;padding:10px 14px;border-left:4px solid #B4512C;background:#FBF4E4;white-space:pre-wrap">${esc(message)}</blockquote>
<p>To answer, just reply to this email. It goes straight to ${esc(name)}, and they will see your address when you do. If you'd rather not reply, ignore this email and nothing is shared.</p>
<p style="font-size:13px;color:#5b6770">You get this because you ticked "OK to contact me" when you shared this on TownTales. To stop messages, email towntalesinfo@gmail.com and we'll switch it off.</p>
<p>TownTales<br><a href="https://www.facebook.com/TownTalesCA/">Follow TownTales on Facebook</a></p></div>`;
  const text = `Hi ${first},\n\n${name} saw "${it.title}" on TownTales (${link}) and sent you a message:\n\n${message}\n\nTo answer, just reply to this email. It goes straight to ${name}, and they will see your address when you do. If you'd rather not reply, ignore this email and nothing is shared.\n\nYou get this because you ticked "OK to contact me" when you shared this on TownTales. To stop messages, email towntalesinfo@gmail.com and we'll switch it off.\n\nTownTales\n\nFollow TownTales on Facebook: https://www.facebook.com/TownTalesCA/`;
  const sr = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>", to: [it.contact_email], reply_to: name.replace(/[<>",]/g, "") + " <" + email + ">", subject: "Someone has a message about your item on TownTales", html, text }),
  });
  if (!sr.ok) return json({ error: "That didn't send. Please try again in a few minutes." }, 502);
  await fetch(SB + "/rest/v1/item_contact_log", { method: "POST", headers: { ...H, Prefer: "return=minimal" }, body: JSON.stringify({ item_id: item, from_email: email, ip }) });
  return json({ ok: true });
});
