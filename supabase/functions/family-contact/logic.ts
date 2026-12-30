// family-contact (Dec 30 2026)
//  send:   a visitor writes to the person who built a tree, only if that person said yes. The builder's email and phone are never returned.
//  peek /  number: the builder, logged in, sends their own phone number to one person who wrote to them.
// The number needs a login on purpose: the link sits in an email that gets quoted when the builder replies, so the link alone must not be enough.
// deno-lint-ignore-file no-explicit-any
const SITE = "https://www.towntales.ca";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>",]+@[^\s@<>",]+\.[^\s@<>",]+$/;
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);
const line = (v: unknown, max: number) => clean(v, max).replace(/\s+/g, " ");
export type Env = { sb: string; key: string; mail: { key: string; from: string } };
type Out = { status: number; body: any };
const no = (error: string, status = 400): Out => ({ status, body: { error } });
const wrap = (h: string) => `<div style="font-family:Arial,sans-serif;font-size:16px;color:#1E2930;max-width:560px;line-height:1.5">${h}<p>TownTales<br><a href="${SITE}">towntales.ca</a></p></div>`;

export async function handle(req: Request, env: Env, f: typeof fetch = fetch): Promise<Out> {
  if (req.method !== "POST") return no("POST only", 405);
  let b: any; try { b = await req.json(); } catch { return no("Body must be JSON"); }
  if (!b || typeof b !== "object") return no("Body must be JSON");
  const H = { apikey: env.key, Authorization: "Bearer " + env.key, "Content-Type": "application/json" };
  // A failed lookup must stop the send, never count as "nothing found".
  const get = async (p: string) => { const r = await f(env.sb + "/rest/v1/" + p, { headers: H }); if (!r.ok) throw new Error("db " + r.status); return await r.json(); };
  const mail = async (to: string, reply: string, subject: string, html: string, text: string) =>
    (await f("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + env.mail.key, "Content-Type": "application/json" }, body: JSON.stringify({ from: env.mail.from, to: [to], reply_to: reply, subject, html, text }) })).ok;
  const owner = async (id: string) => { const r = await f(env.sb + "/auth/v1/admin/users/" + id, { headers: H }); return r.ok ? await r.json() : null; };
  try {
    if (b.action === "peek" || b.action === "number") return await number();
    return await send();
  } catch (e) { console.error("family-contact", String((e as Error).message)); return no("Something went wrong. Please try again in a few minutes.", 502); }

  async function send(): Promise<Out> {
    if (b.hp || (Number.isFinite(b.secs) && b.secs < 3)) return { status: 200, body: { ok: true } }; // bots: pretend it worked
    const slug = String(b.tree ?? ""), name = line(b.name, 80).replace(/[<>",]/g, ""), email = line(b.email, 200).toLowerCase(), message = clean(b.message, 1500);
    if (!/^[a-z0-9-]{1,120}$/.test(slug)) return no("That tree wasn't found.");
    if (name.length < 2) return no("Please add your name.");
    if (!EMAIL.test(email)) return no("That email doesn't look right.");
    if (message.length < 5) return no("Write a short message first.");
    if ((message.match(/https?:\/\/|www\./gi) || []).length > 1) return no("Please keep it to one link at most.");
    const t = (await get(`family_trees?slug=eq.${slug}&status=eq.published&select=id,slug,title,owner,owner_name`))[0];
    const c = t && (await get(`family_contact?tree=eq.${t.id}&ok=is.true&select=phone`))[0];
    if (!t || !c) return no("This family isn't taking messages.", 404);
    const ip = (req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim().slice(0, 64);
    const day = encodeURIComponent(new Date(Date.now() - 86400_000).toISOString());
    const L = "family_contact_log?select=id,created_at&created_at=gte." + day;
    const [byEmail, byIp, byTree, same] = await Promise.all([get(L + "&from_email=eq." + encodeURIComponent(email)), get(L + "&ip=eq." + encodeURIComponent(ip)), get(L + "&tree=eq." + t.id), get(L + "&tree=eq." + t.id + "&from_email=eq." + encodeURIComponent(email))]);
    if (same.length) return no("You already sent this family a message today. Please wait for a reply.", 429);
    if (byEmail.length >= 3 || byIp.length >= 8 || byTree.length >= 5) return no("Too many messages today. Please try again tomorrow.", 429);
    if (!env.mail.key) return no("Messages aren't switched on yet.", 503);
    const o = await owner(t.owner);
    if (!o || !EMAIL.test(String(o.email || ""))) return no("This family isn't taking messages.", 404);
    const ins = await f(env.sb + "/rest/v1/family_contact_log", { method: "POST", headers: { ...H, Prefer: "return=representation" }, body: JSON.stringify({ tree: t.id, from_name: name, from_email: email, ip }) });
    if (!ins.ok) throw new Error("log " + ins.status);
    const id = (await ins.json())[0].id;
    const first = line(t.owner_name, 80).split(" ")[0] || "there", edit = `${SITE}/#fam-edit-${t.slug}`, num = `${SITE}/#fam-number-${id}`;
    const html = wrap(`<p>Hi ${esc(first)},</p><p><b>${esc(name)}</b> found your family tree, <b>${esc(t.title)}</b>, on TownTales and may be related to you. They wrote:</p>
<blockquote style="margin:14px 0;padding:10px 14px;border-left:4px solid #B4512C;background:#FBF4E4;white-space:pre-wrap">${esc(message)}</blockquote>
<p><b>To answer, just reply to this email.</b> It goes straight to ${esc(name)}, and they will see your email address. If you don't reply, they never see it.</p>
${c.phone ? `<p>Rather talk? <a href="${num}">Send ${esc(name)} your phone number</a>. We only send it if you press the button.</p>` : ""}
<p style="font-size:14px;color:#5b6770">We can't check who people are. Please don't send money, or ID or bank details, to someone you only know from a message.</p>
<p style="font-size:14px;color:#5b6770">You get this because you said relatives can contact you. <a href="${edit}">Turn messages off</a> any time.</p>`);
    const text = `Hi ${first},\n\n${name} found your family tree, ${t.title}, on TownTales and may be related to you. They wrote:\n\n${message}\n\nTo answer, just reply to this email. It goes straight to ${name}, and they will see your email address. If you don't reply, they never see it.\n${c.phone ? `\nRather talk? Send ${name} your phone number: ${num}\nWe only send it if you press the button.\n` : ""}\nWe can't check who people are. Please don't send money, or ID or bank details, to someone you only know from a message.\n\nYou get this because you said relatives can contact you. Turn messages off any time: ${edit}\n\nTownTales\n${SITE}`;
    if (!await mail(o.email, `${name} <${email}>`, `${name} may be related to you (TownTales)`, html, text)) {
      await f(env.sb + "/rest/v1/family_contact_log?id=eq." + id, { method: "DELETE", headers: H }); // it never arrived, so they may try again
      return no("That didn't send. Please try again in a few minutes.", 502);
    }
    return { status: 200, body: { ok: true } };
  }

  async function number(): Promise<Out> {
    const id = String(b.id ?? ""); if (!UUID.test(id)) return no("That link isn't valid.", 404);
    const ur = await f(env.sb + "/auth/v1/user", { headers: { apikey: env.key, Authorization: req.headers.get("authorization") || "" } });
    const me = ur.ok ? await ur.json() : null; if (!me || !me.id) return no("Please log in first.", 401);
    const l = (await get(`family_contact_log?id=eq.${id}&select=id,tree,from_name,from_email,number_sent_at`))[0];
    const t = l && (await get(`family_trees?id=eq.${l.tree}&owner=eq.${me.id}&select=id,slug,title,owner_name`))[0];
    if (!t) return no("That message wasn't found for this login. Log in with the email your tree is saved under.", 404);
    const c = (await get(`family_contact?tree=eq.${t.id}&ok=is.true&select=phone`))[0], phone = c && c.phone;
    if (b.action === "peek") return { status: 200, body: { ok: true, name: l.from_name, tree: t.title, slug: t.slug, phone: phone || null, sent: !!l.number_sent_at } };
    if (l.number_sent_at) return { status: 200, body: { ok: true, already: true } };
    if (!phone) return no("There's no phone number saved on your tree.", 409);
    if (!env.mail.key) return no("Messages aren't switched on yet.", 503);
    const who = line(t.owner_name, 80) || "The person who built the tree";
    const html = wrap(`<p>Hi ${esc(l.from_name)},</p><p>You wrote to the family behind <b>${esc(t.title)}</b> on TownTales. <b>${esc(who)}</b> would like to hear from you and asked us to pass on this phone number:</p><p style="font-size:22px"><b>${esc(phone)}</b></p><p style="font-size:14px;color:#5b6770">Please keep it to yourself and don't share it with anyone else.</p>`);
    const text = `Hi ${l.from_name},\n\nYou wrote to the family behind ${t.title} on TownTales. ${who} would like to hear from you and asked us to pass on this phone number:\n\n${phone}\n\nPlease keep it to yourself and don't share it with anyone else.\n\nTownTales\n${SITE}`;
    if (!await mail(l.from_email, "towntalesinfo@gmail.com", `${who} sent you their phone number (TownTales)`, html, text)) return no("That didn't send. Please try again in a few minutes.", 502);
    await f(env.sb + "/rest/v1/family_contact_log?id=eq." + id, { method: "PATCH", headers: { ...H, Prefer: "return=minimal" }, body: JSON.stringify({ number_sent_at: new Date().toISOString() }) });
    return { status: 200, body: { ok: true } };
  }
}
