// Transactional email (Resend, same account as book-notify). Never blocks or fails the thing that triggered it.
// Needs RESEND_API_KEY. Optional: MAIL_FROM (falls back to BOOK_MAIL_FROM, then books@towntales.ca).
// deno-lint-ignore-file no-explicit-any
export const SITE = "https://www.towntales.ca";
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const editUrl = (id: string, key: string) => `${SITE}/edit/${id}#k=${key}`;

export async function sendMail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) { console.warn("mail skipped (no RESEND_API_KEY):", subject); return false; }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: Deno.env.get("MAIL_FROM") || Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>",
        to: [to], reply_to: "towntalesinfo@gmail.com", subject, html, text,
      }),
    });
    if (!r.ok) console.error("mail failed", r.status, (await r.text()).slice(0, 200));
    return r.ok;
  } catch (e) { console.error("mail error", (e as Error).message); return false; }
}

const shell = (inner: string) => `<div style="font:16px/1.55 Georgia,serif;color:#1E2930;max-width:560px">${inner}
<p style="font-size:13px;color:#5b6770">TownTales · Every town has a story. Let's keep it. Questions? Just reply to this email.</p></div>`;
const btn = (href: string, label: string) => `<p><a href="${esc(href)}" style="display:inline-block;background:#B4512C;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">${esc(label)}</a></p>`;
const first = (n: string) => esc(String(n || "").trim().split(/\s+/)[0] || "there");
const editNote = (link: string) => `<p>Need to change something later, or add a photo? Use your private link. There's no password and no account:</p>${btn(link, "Edit your page")}<p style="font-size:14px;color:#5b6770">Keep this email. Anyone with the link can edit, so please don't forward it. Changes to a page that's already live are checked by a volunteer before they show.</p>`;

export function honourPaidMail(buyer: string, person: string, edit: string) {
  return {
    subject: `We've got ${person}'s Honour Page`,
    html: shell(`<p>Hi ${first(buyer)},</p><p>Thank you. Your payment went through and we have ${esc(person)}'s Honour Page. A volunteer will look it over, usually within 2 days, and we'll email you the moment it's live.</p>${editNote(edit)}<p>Thank you for helping keep your family's story.<br>TownTales</p>`),
    text: `Hi ${String(buyer).split(/\s+/)[0] || "there"},\n\nThank you. Your payment went through and we have ${person}'s Honour Page. A volunteer will look it over, usually within 2 days, and we'll email you the moment it's live.\n\nNeed to change something later, or add a photo? Your private link (no password, please don't forward it):\n${edit}\n\nTownTales`,
  };
}

export function honourLiveMail(buyer: string, person: string, page: string, cert: string | null, edit: string) {
  return {
    subject: `${person}'s Honour Page is live`,
    html: shell(`<p>Hi ${first(buyer)},</p><p>${esc(person)}'s Honour Page is live. It stays at this address for good, so you can share it with the family.</p>${btn(page, `See ${person}'s page`)}${cert ? `<p>Your printable certificate: <a href="${esc(cert)}">open it here</a>, then choose "Print or save as PDF".</p>` : ""}${editNote(edit)}<p>Thank you.<br>TownTales</p>`),
    text: `Hi ${String(buyer).split(/\s+/)[0] || "there"},\n\n${person}'s Honour Page is live. It stays at this address for good:\n${page}\n${cert ? `\nYour printable certificate: ${cert}\n` : ""}\nTo change something or add a photo, use your private link (no password, please don't forward it):\n${edit}\n\nTownTales`,
  };
}

export function treeLiveMail(who: string, title: string, page: string, edit: string) {
  return {
    subject: `${title} is live on TownTales`,
    html: shell(`<p>Hi ${first(who)},</p><p>Your family tree, <b>${esc(title)}</b>, has been checked and is live.</p>${btn(page, "See the family tree")}<p>Need to add someone or fix a date? Use your private link. There's no password and no account:</p>${btn(edit, "Edit your tree")}<p style="font-size:14px;color:#5b6770">Keep this email and please don't forward it. Changes to a live tree are checked by a volunteer before they show.</p><p>Thank you.<br>TownTales</p>`),
    text: `Hi ${String(who).split(/\s+/)[0] || "there"},\n\nYour family tree, ${title}, has been checked and is live:\n${page}\n\nTo add someone or fix a date, use your private link (no password, please don't forward it):\n${edit}\n\nTownTales`,
  };
}

export function editApprovedMail(who: string, what: string, page: string) {
  return {
    subject: `Your changes to ${what} are live`,
    html: shell(`<p>Hi ${first(who)},</p><p>Your changes to <b>${esc(what)}</b> have been checked and are now live.</p>${btn(page, "See it")}<p>Thank you.<br>TownTales</p>`),
    text: `Hi ${String(who).split(/\s+/)[0] || "there"},\n\nYour changes to ${what} have been checked and are now live:\n${page}\n\nTownTales`,
  };
}

export function linksMail(items: { label: string; edit: string }[]) {
  return {
    subject: "Your TownTales edit links",
    html: shell(`<p>You asked for your edit link${items.length > 1 ? "s" : ""}. Here ${items.length > 1 ? "they are" : "it is"}:</p>${items.map((i) => `<p><b>${esc(i.label)}</b><br><a href="${esc(i.edit)}">${esc(i.edit)}</a></p>`).join("")}<p style="font-size:14px;color:#5b6770">Anyone with a link can edit that page, so please don't forward this email. If you didn't ask for this, you can ignore it.</p>`),
    text: `You asked for your edit link${items.length > 1 ? "s" : ""}:\n\n${items.map((i) => `${i.label}\n${i.edit}`).join("\n\n")}\n\nAnyone with a link can edit that page, so please don't forward this email. If you didn't ask for this, you can ignore it.\n\nTownTales`,
  };
}
