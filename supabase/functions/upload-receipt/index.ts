// upload-receipt (Dec 7 2026): emails a short "we got your upload" receipt to people who left an email address on the upload form.
// Called every 3 minutes by the database (upload_receipt_tick, pg_cron + pg_net). One email per upload (batch), max one per address per hour.
// Dec 29 2026: when someone picked "I'm not sure" for whose photo it is, the same email asks who owns it (Row.asks = those titles).
// POST JSON with header x-notify-key (same secret as follow-notify, FOLLOW_NOTIFY_KEY): {action:"send"} sends up to 20 pending receipts.
const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://www.towntales.ca";
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const H = { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": "application/json" };
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rpc = (name: string, args: unknown) => fetch(SB + "/rest/v1/rpc/" + name, { method: "POST", headers: H, body: JSON.stringify(args) });

type Row = { key: string; email: string; town_slug: string; town_name: string; name: string; code: string | null; n: number; asks?: string[] | null };

function build(r: Row) {
  const first = String(r.name || "").trim().split(/\s+/)[0] || "there";
  const town = r.town_name;
  const what = r.n > 1 ? `your ${r.n} items for ${town}` : `your item for ${town}`;
  const status = r.code ? `${SITE}/#status-${encodeURIComponent(r.code)}` : `${SITE}/${encodeURIComponent(r.town_slug)}`;
  const asks = (r.asks || []).map((t) => String(t || "").trim()).filter(Boolean);
  const one = asks.length === 1;
  const list = asks.slice(0, 5).map((t) => `“${t.slice(0, 90)}”`).join(", ") + (asks.length > 5 ? ` and ${asks.length - 5} more` : "");
  const q = asks.length ? [
    `You told us you’re not sure who owns ${list}. We hope to print a ${town} history book one day, and we can only print what we’re allowed to.`,
    `Do you know who owns ${one ? "it" : "them"}, or where ${one ? "it" : "they"} came from? If ${one ? "it’s" : "they’re"} yours or your family’s, is it OK for us to print ${one ? "it" : "them"} with credit to you? Just reply to this email. A name or a guess helps.`,
    `If you don’t know, that’s fine. We won’t print ${one ? "it" : "them"} unless we find out we’re allowed to. ${one ? "It" : "They"} can still go on the town’s page.`,
  ] : [];
  const askHtml = q.length ? `<div style="background:#F6EBD3;border:2px solid #8A5A12;padding:14px 16px;margin:0 0 18px"><p style="margin:0 0 10px"><strong>One quick question</strong></p>${q.map((p, i) => `<p style="margin:0${i < 2 ? " 0 10px" : ""}">${esc(p)}</p>`).join("")}</div>` : "";
  const askText = q.length ? `ONE QUICK QUESTION\n\n${q.join("\n\n")}\n\n` : "";
  const html = `<div style="background:#FBF4E4;padding:24px 12px;font:16px/1.55 Georgia,serif;color:#1E2930">
<div style="max-width:560px;margin:0 auto;background:#fff;border:2px solid #2E251D">
<div style="background:#B4512C;color:#fff;text-align:center;padding:22px 18px;font-size:24px;font-weight:bold">We got it. Thank you!</div>
<div style="padding:24px 24px 8px">
<p style="margin:0 0 14px">Hi ${esc(first)},</p>
<p style="margin:0 0 14px">TownTales received ${esc(what)}. We take a quick look at new uploads, then they go into ${esc(town)}’s archive.</p>
${askHtml}
${r.code ? `<p style="margin:0 0 14px">Your code is <strong>${esc(r.code)}</strong>. Use the button below any time to see where your items stand.</p>` : ""}
<p style="text-align:center;margin:22px 0"><a href="${status}" style="display:inline-block;background:#B4512C;color:#fff;padding:14px 24px;text-decoration:none;font-weight:bold;font-size:17px">${r.code ? "See where it stands" : "Visit " + esc(town)}</a></p>
<p style="margin:0 0 18px">TownTales</p><p style="margin:0 0 18px"><a href="https://www.facebook.com/TownTalesCA/">Follow TownTales on Facebook</a></p></div>
<div style="border-top:1px solid #d8cfbd;padding:12px 24px;font-size:13px;color:#5b6770">You’re getting this once because you left your email when you shared something on TownTales. We won’t add you to any list.</div>
</div></div>`;
  const text = `We got it. Thank you!\n\nHi ${first},\n\nTownTales received ${what}. We take a quick look at new uploads, then they go into ${town}'s archive.\n\n${askText}${r.code ? `Your code is ${r.code}. See where your items stand: ${status}\n\n` : ""}TownTales\n\nYou're getting this once because you left your email when you shared something on TownTales. We won't add you to any list.\n\nFollow TownTales on Facebook: https://www.facebook.com/TownTalesCA/`;
  return { html, text, subject: q.length ? `We got your upload for ${town}. One quick question` : `We got your upload for ${town}` };
}

async function sendMail(to: string, m: { html: string; text: string; subject: string }) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>", to: [to], reply_to: "towntalesinfo@gmail.com", subject: m.subject, html: m.html, text: m.text }),
  });
  if (!r.ok) throw new Error("Resend " + r.status + " " + (await r.text()).slice(0, 200));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const k = Deno.env.get("FOLLOW_NOTIFY_KEY");
  if (!k || req.headers.get("x-notify-key") !== k) return json({ error: "Bad key" }, 401);
  let b: any = {}; try { b = await req.json(); } catch { /* empty */ }
  if (b.action !== "send" && b.action !== "receipts") return json({ error: "Unknown action" }, 400);
  try {
    const rows: Row[] = await rpc("upload_receipt_pending", { p_limit: 20 }).then((r) => r.json());
    if (!Array.isArray(rows)) return json({ error: "Couldn't read the waiting list" }, 500);
    let sent = 0; const failed: string[] = [];
    for (const r of rows) {
      try { await sendMail(r.email, build(r)); await rpc("upload_receipt_mark", { p_key: r.key }); sent++; }
      catch (e) { failed.push(String((e as Error).message).slice(0, 120)); if (/RESEND_API_KEY/.test(String((e as Error).message))) break; }
      await sleep(600);
    }
    return json({ ok: failed.length === 0, sent, failed, more: rows.length === 20 });
  } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); }
});
