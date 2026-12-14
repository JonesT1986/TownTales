// book-notify (Nov 26 2026): admin-only. Marks a town's book finished and emails everyone who asked for it, once each.
// POST JSON with header x-admin-key (same key as the main api function):
//   {action:"list"}                         -> finished books + how many are waiting per town
//   {action:"ready", slug, pages, title?}   -> mark a town's book finished (pages = interior page count)
//   {action:"unready", slug}                -> take it back off the shelf
//   {action:"test", slug, to}               -> send one sample "it's ready" email to `to` (marks nobody)
//   {action:"revise", slug, note?}        -> book was rebuilt: revision +1, new snapshot of the town's data
//   {action:"changes", slug}               -> what has been added to the town's page since the book's current revision
//   {action:"send", slug}                   -> email everyone on that town's list who said yes and hasn't been emailed (max 80 per call)
//   {action:"msg-send", subject, body, ids? | slug?, test_to?}
//                                          -> (Dec 10 2026) Travis's own email to one person (ids) or everyone waiting on a town (slug).
//                                             {first} {name} {town} {book_link} fill in per person. Skips people who unsubscribed
//                                             or are marked do-not-contact. test_to sends one sample and logs nothing. Max 80 per call.
//   {action:"msg-history", slug?}           -> recent messages + when each waiting person was last emailed
//   {action:"wl-extra"}                      -> (Dec 10) note + Ordered/Paid for every request (town and RM)
//   {action:"wl-set", id, note?, status?}    -> save a note and/or Ordered/Paid ('' | 'ordered' | 'paid') on one request
//   msg-send also takes RM requests: their ids, or slug "rm/<rm slug>" for everyone waiting on an RM book.
// Needs secrets: RESEND_API_KEY, TOWNTALES_ADMIN_KEY (already set). Optional: BOOK_MAIL_FROM.
const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://www.towntales.ca";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, x-admin-key, authorization, apikey", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const H = { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": "application/json" };
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rest = (path: string, init: RequestInit = {}) => fetch(SB + "/rest/v1/" + path, { ...init, headers: { ...H, ...(init.headers || {}) } });


const count = async (path: string) => {
  const r = await rest(path, { method: "HEAD", headers: { Prefer: "count=exact" } });
  const m = /\/(\d+)$/.exec(r.headers.get("content-range") || "");
  return m ? Number(m[1]) : 0;
};
// A small record of how much the town's page held when the book was built, so later changes can be spotted.
async function snapshotOf(slug: string) {
  const s = encodeURIComponent(slug);
  const [timeline, items, people] = await Promise.all([count(`timeline?town=eq.${s}&select=id`), count(`items?town=eq.${s}&status=eq.published&select=id`), count(`memorials?town=eq.${s}&status=eq.published&select=id`)]);
  return { timeline, items, people, at: new Date().toISOString() };
}

function email(town: string, slug: string, name: string, token: string) {
  const first = esc(String(name || "").trim().split(/\s+/)[0] || "there");
  const link = `${SITE}/${encodeURIComponent(slug)}/book`;
  const unsub = `${SITE}/books/unsubscribe?t=${token}`;
  const t = esc(town);
  const html = `<div style="font:16px/1.55 Georgia,serif;color:#1E2930;max-width:560px">
<p>Hi ${first},</p>
<p>You asked us to let you know when the <b>${t}</b> book was ready. It is.</p>
<p><a href="${link}" style="display:inline-block;background:#B4512C;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">Take a look at the ${t} book</a></p>
<p>You can see the cover, the contents and real pages from inside before you decide. There's no pressure to buy.</p>
<p>If you do, printed copies are made to order by Lulu and shipping anywhere in Canada is included. Please allow 4 to 6 weeks for a printed copy to arrive. The digital edition is a PDF we email to you.</p>
<p>Thank you for asking for it.<br>TownTales<br><a href="https://www.facebook.com/TownTalesCA/">Follow TownTales on Facebook</a></p>
<p style="font-size:13px;color:#5b6770">You're getting this once because you asked for the ${t} book at towntales.ca. <a href="${unsub}">Unsubscribe</a></p></div>`;
  const text = `Hi ${String(name || "").trim().split(/\s+/)[0] || "there"},\n\nYou asked us to let you know when the ${town} book was ready. It is.\n\nTake a look: ${link}\n\nYou can see the cover, the contents and real pages from inside before you decide. No pressure to buy.\n\nPrinted copies are made to order by Lulu, and shipping anywhere in Canada is included. Please allow 4 to 6 weeks for a printed copy. The digital edition is a PDF we email to you.\n\nThank you for asking for it.\nTownTales\nFollow us on Facebook: https://www.facebook.com/TownTalesCA/\n\nYou're getting this once because you asked for the ${town} book at towntales.ca. Unsubscribe: ${unsub}`;
  return { html, text, unsub };
}

async function sendMail(to: string, town: string, slug: string, name: string, token: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY is not set yet");
  const m = email(town, slug, name, token);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>", to: [to], reply_to: "towntalesinfo@gmail.com",
      subject: `The ${town} book is ready: take a look`, html: m.html, text: m.text,
      headers: { "List-Unsubscribe": `<${m.unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    }),
  });
  if (!r.ok) throw new Error("Resend " + r.status + " " + (await r.text()).slice(0, 200));
}


// ---------- Dec 10 2026: Travis's own messages to people waiting on a book ----------
const linkify = (h: string) => h.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1">$1</a>');
function fill(tpl: string, p: { first: string; name: string; town: string; link: string }) {
  return tpl.replace(/\{first\}/gi, p.first).replace(/\{name\}/gi, p.name).replace(/\{town\}/gi, p.town).replace(/\{book_link\}/gi, p.link);
}
async function sendOwn(to: string, subject: string, body: string, who: { name: string; town: string; slug: string; token: string | null }) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY is not set yet");
  const name = String(who.name || "").trim(), first = name.split(/\s+/)[0] || "there";
  const link = !who.slug ? SITE : who.slug.startsWith("rm/") ? `${SITE}/rm/${encodeURIComponent(who.slug.slice(3))}` : `${SITE}/${encodeURIComponent(who.slug)}/book`;
  const p = { first, name: name || "there", town: who.town || "your town", link };
  const subj = fill(subject, p).slice(0, 200), text0 = fill(body, p);
  const unsub = who.token ? `${SITE}/books/unsubscribe?t=${who.token}` : "";
  const paras = text0.trim().split(/\n{2,}/).map((x) => "<p>" + linkify(esc(x)).replace(/\n/g, "<br>") + "</p>").join("\n");
  const html = `<div style="font:16px/1.55 Georgia,serif;color:#1E2930;max-width:560px">\n${paras}\n<p>TownTales<br><a href="https://www.facebook.com/TownTalesCA/">Follow TownTales on Facebook</a></p>\n<p style="font-size:13px;color:#5b6770">You're getting this because you asked for ${esc(p.town === "your town" ? "a town" : "the " + p.town)} book at towntales.ca. Just hit Reply to write back.${unsub ? ` <a href="${unsub}">Unsubscribe</a>` : ""}</p></div>`;
  const text = `${text0.trim()}\n\nTownTales\nFollow us on Facebook: https://www.facebook.com/TownTalesCA/\n\nYou're getting this because you asked for a book at towntales.ca. Just hit Reply to write back.${unsub ? "\nUnsubscribe: " + unsub : ""}`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>", to: [to], reply_to: "towntalesinfo@gmail.com",
      subject: subj, html, text, ...(unsub ? { headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
    }),
  });
  if (!r.ok) throw new Error("Resend " + r.status + " " + (await r.text()).slice(0, 200));
}
const UUIDRE = /^[0-9a-f-]{36}$/i;
async function msgSend(b: any) {
  const subject = String(b.subject || "").trim().slice(0, 200), body = String(b.body || "").trim().slice(0, 8000);
  if (subject.length < 2) return json({ error: "Write a subject" }, 400);
  if (body.length < 5) return json({ error: "Write a message" }, 400);
  const ids = (Array.isArray(b.ids) ? b.ids : []).map(String).filter((x: string) => UUIDRE.test(x)).slice(0, 500);
  const slug = String(b.slug || "").toLowerCase();
  const rmOnly = slug.startsWith("rm/"), place = rmOnly ? slug.slice(3) : slug;
  if (!ids.length && !/^[a-z0-9-]{2,80}$/.test(place)) return json({ error: "Pick a person or a town" }, 400);
  const sel = "&order=created_at.asc&limit=1000" + (ids.length ? "&id=in.(" + ids.join(",") + ")" : "");
  const [tRows, rRows]: any[] = await Promise.all([
    rmOnly ? [] : rest("book_interest?select=id,town,name,email,updates_ok,unsub_token,created_at" + sel + (ids.length ? "" : "&town=eq." + encodeURIComponent(place))).then((r) => r.json()),
    (ids.length || rmOnly) ? rest("rm_book_interest?select=id,rm,name,email,updates_ok,unsub_token,created_at" + sel + (ids.length ? "" : "&rm=eq." + encodeURIComponent(place))).then((r) => r.json()) : [],
  ]);
  const rows: any[] = [...(Array.isArray(tRows) ? tRows : []), ...(Array.isArray(rRows) ? rRows.map((r: any) => ({ ...r, town: "rm/" + r.rm, rm: r.rm })) : [])];
  if (!rows.length) return json({ error: "Nobody found to email" }, 404);
  const slugs = [...new Set(rows.filter((r) => !r.rm).map((r) => r.town))], rmSlugs = [...new Set(rows.filter((r) => r.rm).map((r) => r.rm))];
  const q = (xs: string[]) => xs.map((x) => '"' + x + '"').join(",");
  const [towns, rms]: any[] = await Promise.all([
    slugs.length ? rest("towns?slug=in.(" + q(slugs) + ")&select=slug,name").then((r) => r.json()) : [],
    rmSlugs.length ? rest("rms?slug=in.(" + q(rmSlugs) + ")&select=slug,name").then((r) => r.json()) : [],
  ]);
  const tn: Record<string, string> = {}; for (const t of towns || []) tn[t.slug] = t.name; for (const m of rms || []) tn["rm/" + m.slug] = "RM of " + m.name;
  const test = String(b.test_to || "").trim();
  if (test) {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(test)) return json({ error: "Enter a valid email for the test" }, 400);
    const r = rows[0];
    await sendOwn(test, "[TEST] " + subject, body, { name: r.name, town: tn[r.town] || "", slug: r.town, token: null });
    return json({ ok: true, test: true, sent: 1 });
  }
  const emails = [...new Set(rows.map((r) => String(r.email || "").toLowerCase()).filter(Boolean))];
  const blocked: any[] = emails.length ? await rest("people?do_not_contact=is.true&email=in.(" + emails.map((e) => '"' + e.replace(/"/g, "") + '"').join(",") + ")&select=email").then((r) => r.json()) : [];
  const dnc = new Set((Array.isArray(blocked) ? blocked : []).map((x) => x.email));
  const seen = new Set<string>(); const todo: any[] = []; const skipped: string[] = [];
  for (const r of rows) {
    const e = String(r.email || "").toLowerCase();
    if (!e || seen.has(e)) continue; seen.add(e);
    if (!r.updates_ok) { skipped.push(e + " (unsubscribed)"); continue; }
    if (dnc.has(e)) { skipped.push(e + " (do not contact)"); continue; }
    todo.push(r);
  }
  // A town send skips anyone already sent this exact subject, so clicking again continues the batch instead of repeating.
  let already = new Set<string>();
  if (!ids.length && todo.length) {
    const prev: any[] = await rest("book_message_sends?select=email,book_messages!inner(subject,town)&sent_at=not.is.null&book_messages.town=eq." + encodeURIComponent(slug) + "&book_messages.subject=eq." + encodeURIComponent(subject)).then((r) => r.json());
    already = new Set((Array.isArray(prev) ? prev : []).map((x) => String(x.email).toLowerCase()));
  }
  const left = todo.filter((r) => !already.has(String(r.email).toLowerCase()));
  if (!left.length) return json({ ok: true, sent: 0, failed: [], skipped, remaining: 0, note: todo.length ? "Everyone here already got this message." : "" });
  const batch = left.slice(0, 80);
  const [msg] = await rest("book_messages", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ town: ids.length ? (slugs.length === 1 ? slugs[0] : "") : slug, subject, body, recipients: batch.length }) }).then((r) => r.json());
  let sent = 0; const failed: string[] = [];
  for (const r of batch) {
    let err: string | null = null;
    try { await sendOwn(r.email, subject, body, { name: r.name, town: tn[r.town] || "", slug: r.town, token: r.unsub_token }); sent++; }
    catch (e) { err = String((e as Error).message).slice(0, 200); failed.push(r.email + ": " + err); }
    if (msg?.id) await rest("book_message_sends", { method: "POST", body: JSON.stringify({ message_id: msg.id, interest_id: r.id, email: String(r.email).toLowerCase(), sent_at: err ? null : new Date().toISOString(), error: err }) });
    if (err && /RESEND_API_KEY/.test(err)) break;
    if (batch.length > 1) await sleep(600);
  }
  if (msg?.id) await rest("book_messages?id=eq." + msg.id, { method: "PATCH", body: JSON.stringify({ sent }) });
  return json({ ok: failed.length === 0, sent, failed, skipped, remaining: left.length - batch.length });
}
async function wlExtra() {
  const [a, r] = await Promise.all([
    rest("book_interest?select=id,admin_note,order_status&or=(admin_note.neq.,order_status.neq.)&limit=10000").then((x) => x.json()),
    rest("rm_book_interest?select=id,admin_note,order_status&or=(admin_note.neq.,order_status.neq.)&limit=10000").then((x) => x.json()),
  ]);
  const out: Record<string, { note: string; status: string }> = {};
  for (const x of [...(Array.isArray(a) ? a : []), ...(Array.isArray(r) ? r : [])]) out[x.id] = { note: x.admin_note || "", status: x.order_status || "" };
  return json({ extra: out });
}
async function wlSet(b: any) {
  const id = String(b.id || "");
  if (!UUIDRE.test(id)) return json({ error: "Bad id" }, 400);
  const patch: Record<string, string> = {};
  if (typeof b.note === "string") patch.admin_note = b.note.slice(0, 2000);
  if (typeof b.status === "string") { if (!["", "ordered", "paid"].includes(b.status)) return json({ error: "Bad status" }, 400); patch.order_status = b.status; }
  if (!Object.keys(patch).length) return json({ error: "Nothing to save" }, 400);
  for (const t of ["book_interest", "rm_book_interest"]) {
    const r = await rest(t + "?id=eq." + id, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(patch) });
    if (!r.ok) return json({ error: "Couldn't save: " + (await r.text()).slice(0, 200) }, 500);
    const got = await r.json(); if (Array.isArray(got) && got.length) return json({ ok: true });
  }
  return json({ error: "Not found" }, 404);
}
async function msgHistory(b: any) {
  const slug = String(b.slug || "").toLowerCase();
  const mq = "book_messages?select=id,town,subject,body,recipients,sent,created_at&order=created_at.desc&limit=" + (slug ? "30&town=eq." + encodeURIComponent(slug) : "30");
  const [messages, sends] = await Promise.all([
    rest(mq).then((r) => r.json()),
    rest("book_message_sends?select=interest_id,sent_at,book_messages(subject)&sent_at=not.is.null&order=sent_at.desc&limit=5000").then((r) => r.json()),
  ]);
  const last: Record<string, { at: string; subject: string; n: number }> = {};
  for (const s of Array.isArray(sends) ? sends : []) {
    if (!s.interest_id) continue;
    const o = last[s.interest_id];
    if (o) o.n++; else last[s.interest_id] = { at: s.sent_at, subject: s.book_messages?.subject || "", n: 1 };
  }
  return json({ messages: Array.isArray(messages) ? messages : [], last });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const ak = Deno.env.get("TOWNTALES_ADMIN_KEY");
  if (!ak || req.headers.get("x-admin-key") !== ak) return json({ error: "Bad admin key" }, 401);
  let b: any = {};
  try { b = await req.json(); } catch { /* empty */ }
  const action = String(b.action || "");
  const slug = String(b.slug || "").toLowerCase();
  try {
    if (action === "list") {
      const [books, waiting] = await Promise.all([
        rest("town_books?select=slug,pages,title,ready_at,revision,revised_at&order=ready_at.desc").then((r) => r.json()),
        rest("book_interest?select=town,updates_ok,notified_at&limit=10000").then((r) => r.json()),
      ]);
      const w: Record<string, { total: number; toEmail: number; emailed: number }> = {};
      for (const x of Array.isArray(waiting) ? waiting : []) {
        const o = (w[x.town] ??= { total: 0, toEmail: 0, emailed: 0 });
        o.total++; if (x.notified_at) o.emailed++; else if (x.updates_ok) o.toEmail++;
      }
      return json({ books, waiting: w, mail_ready: !!Deno.env.get("RESEND_API_KEY") });
    }
    if (action === "msg-send") return await msgSend(b);
    if (action === "msg-history") return await msgHistory(b);
    if (action === "wl-extra") return await wlExtra();
    if (action === "wl-set") return await wlSet(b);
    if (!/^[a-z0-9-]{2,80}$/.test(slug)) return json({ error: "Bad town" }, 400);
    if (action === "ready") {
      const pages = Math.round(Number(b.pages));
      if (!(pages >= 24 && pages <= 800)) return json({ error: "Pages must be between 24 and 800" }, 400);
      const r = await rest("town_books?on_conflict=slug", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ slug, pages, title: b.title ? String(b.title).slice(0, 160) : null, snapshot: await snapshotOf(slug) }) });
      if (!r.ok) return json({ error: "Couldn't save: " + (await r.text()).slice(0, 200) }, 500);
      return json({ ok: true });
    }
    if (action === "unready") {
      const r = await rest("town_books?slug=eq." + encodeURIComponent(slug), { method: "DELETE" });
      return r.ok ? json({ ok: true }) : json({ error: "Couldn't remove" }, 500);
    }
    if (action === "revise") {
      const [cur] = await rest("town_books?slug=eq." + encodeURIComponent(slug) + "&select=revision").then((r) => r.json());
      if (!cur) return json({ error: "Mark this town's book ready first" }, 400);
      const r = await rest("town_books?slug=eq." + encodeURIComponent(slug), { method: "PATCH", body: JSON.stringify({ revision: (cur.revision || 1) + 1, revised_at: new Date().toISOString(), snapshot: await snapshotOf(slug), revision_note: b.note ? String(b.note).slice(0, 300) : null }) });
      return r.ok ? json({ ok: true, revision: (cur.revision || 1) + 1 }) : json({ error: "Couldn't save" }, 500);
    }
    if (action === "changes") {
      const [cur] = await rest("town_books?slug=eq." + encodeURIComponent(slug) + "&select=revision,revised_at,snapshot").then((r) => r.json());
      if (!cur) return json({ error: "No finished book for this town" }, 400);
      const now = await snapshotOf(slug); const was = cur.snapshot || {};
      const fresh: any[] = await rest("items?town=eq." + encodeURIComponent(slug) + "&status=eq.published&created_at=gt." + encodeURIComponent(cur.revised_at) + "&select=title,kind,created_at&order=created_at.desc&limit=40").then((r) => r.json());
      const diff = { timeline: now.timeline - (was.timeline ?? now.timeline), items: now.items - (was.items ?? now.items), people: now.people - (was.people ?? now.people) };
      return json({ revision: cur.revision, revised_at: cur.revised_at, was, now, diff, changed: diff.timeline !== 0 || diff.items !== 0 || diff.people !== 0 || (Array.isArray(fresh) && fresh.length > 0), newItems: Array.isArray(fresh) ? fresh : [] });
    }
    const [t] = await rest("towns?slug=eq." + encodeURIComponent(slug) + "&select=slug,name").then((r) => r.json());
    if (!t) return json({ error: "No such town" }, 404);
    if (action === "test") {
      const to = String(b.to || "").trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json({ error: "Enter a valid email" }, 400);
      await sendMail(to, t.name, slug, "Test", "00000000-0000-0000-0000-000000000000");
      return json({ ok: true, sent: 1 });
    }
    if (action === "send") {
      const [done] = await rest("town_books?slug=eq." + encodeURIComponent(slug) + "&select=slug").then((r) => r.json());
      if (!done) return json({ error: "Mark this town's book ready first" }, 400);
      const rows: any[] = await rest("book_interest?town=eq." + encodeURIComponent(slug) + "&updates_ok=eq.true&notified_at=is.null&select=id,name,email,unsub_token&order=created_at.asc&limit=400").then((r) => r.json());
      const seen = new Set<string>(); const todo: any[] = []; const dupes: string[] = [];
      for (const r of rows) { const e = String(r.email || "").toLowerCase(); if (!e) continue; if (seen.has(e)) dupes.push(r.id); else { seen.add(e); todo.push(r); } }
      const batch = todo.slice(0, 80); let sent = 0; const failed: string[] = [];
      for (const r of batch) {
        try {
          await sendMail(r.email, t.name, slug, r.name, r.unsub_token);
          await rest("book_interest?id=eq." + r.id, { method: "PATCH", body: JSON.stringify({ notified_at: new Date().toISOString() }) });
          sent++;
        } catch (e) { failed.push(String(r.email) + ": " + String((e as Error).message).slice(0, 120)); if (/RESEND_API_KEY/.test(String((e as Error).message))) break; }
        await sleep(600);
      }
      if (dupes.length && batch.length === todo.length) await rest("book_interest?id=in.(" + dupes.join(",") + ")", { method: "PATCH", body: JSON.stringify({ notified_at: new Date().toISOString() }) });
      return json({ ok: failed.length === 0, sent, failed, remaining: Math.max(0, todo.length - batch.length) });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); }
});
