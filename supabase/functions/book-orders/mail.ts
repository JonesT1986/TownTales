// Order emails (Dec 14 2026). Sent by the book-orders function through Resend, from the same sender as the other TownTales emails
// (BOOK_MAIL_FROM, default books@towntales.ca) with replies going to towntalesinfo@gmail.com.
// deno-lint-ignore-file no-explicit-any

export type Mail = { subject: string; html: string; text: string };

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const EDITION: Record<string, string> = { paperback: "Paperback", hardcover: "Hardcover", digital: "Digital edition (PDF)" };
export const money = (c: number | null, cur?: string | null) => (c == null ? "" : "$" + (c / 100).toFixed(2) + " " + String(cur || "cad").toUpperCase());

// Plain lines describing what is in the order. Used by both emails.
export function addonLines(a: any, treeTitle: string | null): string[] {
  const out: string[] = [];
  if (!a) return out;
  if (a.tree) out.push("Family tree page: " + (treeTitle || "your chosen tree"));
  if (a.history) out.push("Family history pages: the " + a.history + " family");
  const r = a.remembrance;
  if (r) out.push("Remembrance pages: " + Number(r.count || 0).toLocaleString("en-CA") + " names");
  if (a.colour) out.push("Colour interior: every page printed in full colour");
  if (a.notes_pages) out.push(a.notes_pages + " lined Notes and Memories pages, added so your book reaches the printer's 24-page minimum");
  return out;
}
function address(o: any): string[] {
  const s = o.ship; if (!s) return [];
  return [s.name, s.line1, s.line2, [s.city, s.province, s.postal].filter(Boolean).join(" "), s.country === "CA" ? "Canada" : s.country].filter(Boolean);
}

export function confirmationMail(o: any, townName: string, treeTitle: string | null): Mail {
  const first = String(o.buyer_name || "").trim().split(/\s+/)[0] || "there";
  const digital = o.edition === "digital";
  const ed = (EDITION[o.edition] || "Book") + (o.copies > 1 ? `, ${o.copies} copies` : "");
  const lines = addonLines(o.addons, treeTitle);
  const to: string[] = digital ? (Array.isArray(o.send_to) && o.send_to.length ? o.send_to : [o.email]) : [];
  const addr = address(o);
  const pages = o.pages ? `, about ${o.pages} pages` : "";
  const next = digital
    ? `We check your book over by hand, then email the PDF to ${to.length > 1 ? "each address above" : "the address above"}.`
    : "We check your book over by hand, then send it to the printer. Printed books are made after you order and take 4 to 6 weeks to arrive. Shipping in Canada is free. To cancel or change your order, reply to this email before it goes to print. If there is a problem with your copy, reply with photos within 14 days of delivery.";
  const rows: [string, string[]][] = [["Book", [`${townName}: a TownTales history. ${ed}${pages}`]]];
  if (lines.length) rows.push(["Also in your book", lines]);
  if (digital) rows.push(["PDF will be emailed to", to]);
  else if (addr.length) rows.push(["Shipping to", addr]);
  rows.push(["Paid", [money(o.amount_cents, o.currency)]]);
  const html = `<div style="font:16px/1.55 Georgia,serif;color:#1E2930;max-width:560px">
<p>Hi ${esc(first)},</p>
<p>Thank you. We got your payment for the <b>${esc(townName)}</b> book.</p>
<table style="border-collapse:collapse;width:100%;font-size:15px">${rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;vertical-align:top;color:#5b6770;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0">${v.map(esc).join("<br>")}</td></tr>`).join("")}</table>
<p><b>What happens next.</b> ${esc(next)}</p>
<p>Your book is the ${esc(townName)} history as it stands today.</p>
<p>Questions or a correction? Just reply to this email.</p>
<p>Thank you for helping keep ${esc(townName)}'s story.<br>TownTales<br><a href="https://www.facebook.com/TownTalesCA/">Follow TownTales on Facebook</a></p>
<p style="font-size:13px;color:#5b6770">You are getting this once because you ordered a book at towntales.ca.</p></div>`;
  const text = `Hi ${first},\n\nThank you. We got your payment for the ${townName} book.\n\n${rows.map(([k, v]) => `${k}:\n  ${v.join("\n  ")}`).join("\n")}\n\nWhat happens next. ${next}\n\nYour book is the ${townName} history as it stands today.\n\nQuestions or a correction? Just reply to this email.\n\nThank you for helping keep ${townName}'s story.\nTownTales\nFollow us on Facebook: https://www.facebook.com/TownTalesCA/\n\nYou are getting this once because you ordered a book at towntales.ca.`;
  return { subject: `Your ${townName} book order`, html, text };
}

// A short note to Travis so he does not have to keep checking the Orders tab.
export function adminMail(o: any, townName: string): Mail {
  const ed = (EDITION[o.edition] || "Book") + (o.copies > 1 ? ` x ${o.copies}` : "");
  const line = `${townName}, ${ed}, ${money(o.amount_cents, o.currency)}, from ${o.buyer_name || "(no name)"} (${o.email || "no email"}).`;
  return {
    subject: `New book order: ${townName} (${EDITION[o.edition] || "book"})`,
    html: `<div style="font:16px/1.5 Georgia,serif;color:#1E2930"><p>${esc(line)}</p><p><a href="https://www.towntales.ca/#admin">Open the Orders tab</a> to see the address and add-ons, print or send it, then press Mark as done.</p></div>`,
    text: `${line}\n\nOpen the Orders tab to see the address and add-ons, print or send it, then press Mark as done: https://www.towntales.ca/#admin`,
  };
}

// Family photo pack: the buyer's note and Travis's note.
export function photoPackMail(t: any, photos: number, o: any): Mail {
  const link = "https://www.towntales.ca/#fam-edit-" + encodeURIComponent(t.slug), paid = money(o.amount_cents, o.currency);
  return {
    subject: `${photos} more photos for ${t.title}`,
    html: `<div style="font:17px/1.55 Georgia,serif;color:#1E2930;max-width:560px"><p>Thank you. You can now add ${photos} more family photos to <b>${esc(t.title)}</b>.</p><p><a href="${link}" style="display:inline-block;background:#B4512C;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Open my family tree</a></p><p>Paid once: ${esc(paid)}. There is no subscription.</p><p>Questions? Just reply to this email.<br>TownTales</p></div>`,
    text: `Thank you. You can now add ${photos} more family photos to ${t.title}.\n\nOpen your family tree: ${link}\n\nPaid once: ${paid}. There is no subscription.\n\nQuestions? Just reply to this email.\nTownTales`,
  };
}
export function photoPackNotice(t: any, photos: number, o: any): Mail {
  const line = `${photos} more family photos, ${money(o.amount_cents, o.currency)}, from ${o.buyer_name || "(no name)"} (${o.email || "no email"})` + (t ? ` for the tree "${t.title}". Nothing to do.` : `. THE TREE WAS DELETED BEFORE THE PAYMENT WENT THROUGH: refund it in Stripe.`);
  return { subject: t ? `Family photo pack sold: ${t.title}` : "Family photo pack needs a refund", html: `<div style="font:16px/1.5 Georgia,serif;color:#1E2930"><p>${esc(line)}</p></div>`, text: line };
}

export async function sendMail(cfg: { key: string; from: string }, to: string, m: Mail, fetchFn: typeof fetch = fetch) {
  const r = await fetchFn("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: "Bearer " + cfg.key, "Content-Type": "application/json" },
    body: JSON.stringify({ from: cfg.from, to: [to], reply_to: "towntalesinfo@gmail.com", subject: m.subject, html: m.html, text: m.text }),
  });
  if (!r.ok) throw new Error("Resend " + r.status + " " + (await r.text()).slice(0, 200));
}
