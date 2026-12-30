// family-notify (Dec 14 2026): emails for family tree helpers. Called every 5 minutes by the database (family_notify_tick) with x-notify-key.
//  - invite: tells a relative they were invited to help build a tree
//  - links (Dec 30 2026): another family asked if someone in both trees is the same person, or said yes
//  - review: tells the tree owner that helpers sent suggestions (one email per tree, after a helper presses "I'm finished")
// deno-lint-ignore-file no-explicit-any
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const SITE = "https://www.towntales.ca";
export type Mail = { subject: string; html: string; text: string };

export function inviteMail(i: any): Mail {
  const who = i.owner_name || "A family member", link = `${SITE}/#fam-join-${i.token}`;
  const html = `<div style="font:16px/1.55 Georgia,serif;color:#1E2930;max-width:560px">
<p>${esc(who)} invited you to help build a family tree on TownTales: <b>${esc(i.title)}</b>.</p>
<p>You can add people and fix details. ${esc(who)} reviews every change before it goes into the tree, so you cannot break anything.</p>
<p><a href="${link}" style="display:inline-block;background:#1E2930;color:#fff;padding:10px 16px;text-decoration:none">Open the invitation</a></p>
<p style="font-size:14px;color:#5b6770">You'll be asked to sign in or create a free account. Please use this email address (${esc(i.email)}) so the invitation matches. If you don't know ${esc(who)}, ignore this email.</p></div>`;
  const text = `${who} invited you to help build a family tree on TownTales: ${i.title}.\n\nYou can add people and fix details. ${who} reviews every change before it goes into the tree.\n\nOpen the invitation: ${link}\n\nSign in or create a free account with this email address (${i.email}). If you don't know ${who}, ignore this email.`;
  return { subject: `${who} invited you to help with the ${i.title} tree`, html, text };
}

export function reviewMail(r: any, ownerName: string): Mail {
  const n = Number(r.n) || 0, by: string[] = (r.by || []).filter(Boolean), link = `${SITE}/#fam-edit-${r.slug}`;
  const names = by.length ? by.join(", ") : "your helpers";
  const html = `<div style="font:16px/1.55 Georgia,serif;color:#1E2930;max-width:560px">
<p>Hi ${esc(ownerName || "there")},</p>
<p><b>${n} change${n === 1 ? "" : "s"}</b> ${n === 1 ? "was" : "were"} suggested for <b>${esc(r.title)}</b> by ${esc(names)}, who finished adding them. Nothing changes in your tree until you accept.</p>
<p><a href="${link}" style="display:inline-block;background:#1E2930;color:#fff;padding:10px 16px;text-decoration:none">Review the changes</a></p>
<p style="font-size:14px;color:#5b6770">You get one email when a helper says they're finished, not one for every change.</p></div>`;
  const text = `Hi ${ownerName || "there"},\n\n${n} change${n === 1 ? "" : "s"} ${n === 1 ? "was" : "were"} suggested for ${r.title} by ${names}, who finished adding them. Nothing changes in your tree until you accept.\n\nReview the changes: ${link}\n\nYou get one email when a helper says they're finished, not one for every change.`;
  return { subject: `${n} suggested change${n === 1 ? "" : "s"} to ${r.title}`, html, text };
}

export function linkMail(l: any): Mail {
  const yes = l.kind === "yes", n = Number(l.n) || 1, who = l.who || "Another family", link = `${SITE}/#fam-edit-${l.slug}`, more = n > 1 ? ` and ${n - 1} more` : "";
  const lead = yes ? `${who} agreed that ${l.name}${more} ${n > 1 ? "are" : "is"} in both your trees. Your tree, ${l.title}, is now linked to theirs.` : `${who} built a family tree on TownTales and thinks ${l.name}${more} ${n > 1 ? "are" : "is"} in both your trees. You may be related.`;
  const next = yes ? "Tap their name in your tree to open the other family's tree." : "Have a look and tell us if it's the same person. If you say yes, the two trees link there. Nothing in your tree changes, and nobody else can edit it.";
  const btn = yes ? "Open my tree" : "Have a look", first = String(l.owner_name || "").trim().split(/\s+/)[0] || "there";
  const html = `<div style="font:16px/1.55 Georgia,serif;color:#1E2930;max-width:560px"><p>Hi ${esc(first)},</p><p>${esc(lead)}</p><p>${esc(next)}</p>
<p><a href="${link}" style="display:inline-block;background:#1E2930;color:#fff;padding:10px 16px;text-decoration:none">${btn}</a></p>
<p style="font-size:14px;color:#5b6770">You get this because you have a family tree on TownTales. We send at most one of these questions a day.</p></div>`;
  return { subject: yes ? `Your family tree is linked to another family` : `Is ${l.name} in both your family trees?`, html, text: `Hi ${first},\n\n${lead}\n\n${next}\n\n${btn}: ${link}\n\nYou get this because you have a family tree on TownTales. We send at most one of these questions a day.` };
}

export type Env = { notifyKey: string; sb: string; key: string; mail: { key: string; from: string } };

export async function handle(req: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<{ status: number; body: any }> {
  if (req.method !== "POST") return { status: 405, body: { error: "POST only" } };
  if (!env.notifyKey || req.headers.get("x-notify-key") !== env.notifyKey) return { status: 401, body: { error: "No" } };
  if (!env.mail.key) return { status: 503, body: { error: "Email not configured" } };
  const h = { apikey: env.key, Authorization: "Bearer " + env.key, "Content-Type": "application/json" };
  const pr = await fetchFn(`${env.sb}/rest/v1/rpc/family_notify_pending`, { method: "POST", headers: h, body: "{}" });
  if (!pr.ok) return { status: 500, body: { error: "Could not read the queue" } };
  const p = await pr.json();
  const send = async (to: string, m: Mail) => {
    const r = await fetchFn("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + env.mail.key, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.mail.from, to: [to], reply_to: "towntalesinfo@gmail.com", subject: m.subject, html: m.html, text: m.text }) });
    if (!r.ok) throw new Error("Resend " + r.status);
  };
  const doneInv: string[] = [], doneTrees: string[] = [];
  for (const i of p.invites ?? []) { try { await send(i.email, inviteMail(i)); doneInv.push(i.id); } catch (e) { console.error("invite", String((e as Error).message)); } }
  for (const r of p.reviews ?? []) {
    try {
      const u = await fetchFn(`${env.sb}/auth/v1/admin/users/${r.owner}`, { headers: h });
      if (!u.ok) continue;
      const user = await u.json();
      if (!user.email) continue;
      await send(user.email, reviewMail(r, r.owner_name || user.user_metadata?.name || ""));
      doneTrees.push(r.tree);
    } catch (e) { console.error("review", String((e as Error).message)); }
  }
  if (doneInv.length || doneTrees.length) {
    await fetchFn(`${env.sb}/rest/v1/rpc/family_notify_done`, { method: "POST", headers: h, body: JSON.stringify({ p_invites: doneInv, p_trees: doneTrees }) });
  }
  // Tree links. Before the database has them this just finds nothing.
  let links = 0;
  const lr = await fetchFn(`${env.sb}/rest/v1/rpc/family_links_pending`, { method: "POST", headers: h, body: "{}" }).catch(() => null);
  const ls = lr && lr.ok ? await lr.json() : [];
  for (const l of Array.isArray(ls) ? ls : []) {
    try {
      const u = await fetchFn(`${env.sb}/auth/v1/admin/users/${l.owner}`, { headers: h }), user = u.ok ? await u.json() : null;
      if (!user || !user.email) continue;
      // Marked first: if marking fails nothing is sent, so nobody can get the same email every five minutes.
      const m = await fetchFn(`${env.sb}/rest/v1/rpc/family_links_mailed`, { method: "POST", headers: h, body: JSON.stringify({ p_kind: l.kind, p_ids: l.ids }) });
      if (!m.ok) throw new Error("mark " + m.status);
      await send(user.email, linkMail(l)); links++;
    } catch (e) { console.error("link", String((e as Error).message)); }
  }
  return { status: 200, body: { ok: true, ...(links ? { links } : {}), invites: doneInv.length, reviews: doneTrees.length } };
}
