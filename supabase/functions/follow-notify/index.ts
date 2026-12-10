// follow-notify (Dec 6 2026): emails the people who follow a town when its book reaches a new stage
// (Book goal, Hardcover goal, Big Book goal, or the finished book). Called every 10 minutes by the database
// (follow_tick, pg_cron + pg_net). Each person is emailed once per stage; people who were not yet following when the stage was
// reached are never emailed about it.
// POST JSON with header x-notify-key (secret FOLLOW_NOTIFY_KEY):
//   {action:"send"}                     -> send up to 40 pending emails
//   {action:"test", to, town?, stage?, requester?} -> send ONE sample to `to` (marks nobody). Default town: first town, stage: book.
// Dec 10 2026: progress steps p50/p75/p90 (share of the Book level's pages) join book/big/ready. People who asked for the
// book (book_interest) also get p50/p75/p90/book, with their own unsubscribe link (book_interest_stage_pending).
// Dec 10 2026: "send" also emails Travis one short notice listing new book sign-ups (book_signup_notice_pending),
// to ADMIN_NOTICE_TO (default towntalesinfo@gmail.com).
// Needs secrets: RESEND_API_KEY (already set), FOLLOW_NOTIFY_KEY. Optional: BOOK_MAIL_FROM.
const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://www.towntales.ca";
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } });
const H = { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": "application/json" };
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rpc = (name: string, args: unknown) => fetch(SB + "/rest/v1/rpc/" + name, { method: "POST", headers: H, body: JSON.stringify(args) });

type Row = { event_id: number; town_slug: string; town_name: string; stage: string; user_id: string; email: string; name: string; progress: any };

// What each stage means, in plain words.
function copy(stage: string, town: string, p: any) {
  const lv = (k: string) => (p?.levels || []).find((l: any) => l.key === k) || {};
  const pagesOf = (k: string) => lv(k).pages;
  if (/^p(50|75|90)$/.test(stage)) {
    const n = stage.slice(1);
    return {
      emoji: "📖", head: `The ${town} book is ${n}% of the way there`, badge: `${n}% OF THE WAY`, plain: true, pct: Number(n),
      lines: [`${town}’s history book is now ${n}% of the way to a full ${pagesOf("book") || 64}-page book. Every photo, story and name that people share helps it grow.`,
        `Have something to add? Old photos, newspaper clippings, family stories, even a phone photo of a picture on the wall all count.`,
        `Can’t wait? You can order a copy of the book as it is today from the book page. Only what’s on the timeline that day gets printed, and you can order an updated copy later.`],
      cta: `See how close ${town} is`,
    };
  }
  switch (stage) {
    case "book": return {
      emoji: "🎉", head: `${town} reached 100%! The book goal is met!`, badge: "100% · BOOK GOAL REACHED", pct: 100,
      lines: [`The people who share ${town}’s history did it: the town now has enough material for a full history book of about ${pagesOf("book") || 64} pages, with a real Main Street cover photo.`,
        `This is a big day for ${town}. Thank you to everyone who sent a photo, a story, a clipping or a name.`,
        `You can look at the book page now and order your copy, paperback, hardcover or digital. History keeps coming in, so the book keeps getting better, and the next goal is the Big Book at ${pagesOf("big") || 120} pages.`],
      cta: `Celebrate and see the ${town} book`,
    };
    case "hardcover": return {
      emoji: "🏆", head: `${town} reached the Hardcover goal!`, badge: "HARDCOVER GOAL REACHED",
      lines: [`The ${town} book has grown to about ${pagesOf("hardcover") || 76} pages, enough to be printed as a hardcover.`,
        `Every story, photo and name that was shared helped get it here.`],
      cta: `See the ${town} book`,
    };
    case "big": return {
      emoji: "🌟", head: `The ${town} Big Book is complete!`, badge: "BIG BOOK GOAL REACHED",
      lines: [`${town} reached the top level: a big book of about ${pagesOf("big") || 120} pages, packed with history from the people who lived it.`,
        `Thank you to everyone who added a story, a photo or a name. This one is a keeper.`],
      cta: `See the ${town} book`,
    };
    default: return {
      emoji: "📖", head: `The ${town} book is ready!`, badge: "THE BOOK IS FINISHED",
      lines: [`The ${town} history book is finished. You can see the cover, the contents and real pages from inside before you decide. There’s no pressure to buy.`,
        `Printed copies are made to order and shipping anywhere in Canada is included. Please allow 4 to 6 weeks for a printed copy to arrive.`],
      cta: `Take a look at the ${town} book`,
    };
  }
}

function build(r: { town_slug: string; town_name: string; stage: string; name: string; progress: any; unsub_token?: string | null; requester?: boolean }) {
  const first = String(r.name || "").trim().split(/\s+/)[0] || "there";
  const c = copy(r.stage, r.town_name, r.progress);
  const link = `${SITE}/${encodeURIComponent(r.town_slug)}/book`;
  const manage = `${SITE}/#following`;
  const t = esc(r.town_name);
  const body = c.lines.map((l) => `<p style="margin:0 0 14px">${esc(l)}</p>`).join("");
  const confetti = c.plain ? "" : c.pct === 100 ? "🎉 🎊 🥳 🎊 🎉<br>✨ 🎆 📖 🎆 ✨" : "🎉 ✨ 🎊 ✨ 🎉";
  const bar = c.pct ? `<div style="max-width:360px;margin:14px auto 0;height:18px;background:#7a3119;border:2px solid #fff"><div style="height:100%;width:${c.pct}%;background:#E3B34A"></div></div>` : "";
  const why = r.requester
    ? `You’re getting this because you asked for the ${t} book at towntales.ca. Thank you for helping keep its story.`
    : `You’re getting this because you follow ${t} on TownTales. Thank you for helping keep its story.`;
  const unsub = r.requester && r.unsub_token ? `${SITE}/books/unsubscribe?t=${r.unsub_token}` : "";
  const foot = r.requester
    ? (unsub ? `Don’t want emails about the ${t} book? <a href="${unsub}">Unsubscribe</a>.` : "")
    : `Don’t want book emails for ${t}? <a href="${manage}">Open your Following list</a> and untick “Email me about the book”, or unfollow.`;
  const html = `<div style="background:#FBF4E4;padding:24px 12px;font:16px/1.55 Georgia,serif;color:#1E2930">
<div style="max-width:560px;margin:0 auto;background:#fff;border:2px solid #2E251D">
<div style="background:${c.plain ? "#1E2930" : "#B4512C"};color:#fff;text-align:center;padding:${c.pct === 100 ? "34px 18px 30px" : "26px 18px 22px"}">
${confetti ? `<div style="font-size:${c.pct === 100 ? 32 : 26}px;letter-spacing:6px;line-height:1.4">${confetti}</div>` : ""}${c.pct === 100 ? `<div style="font:900 64px/1 Georgia,serif;color:#E3B34A;margin-top:8px">100%</div>` : ""}
<div style="display:inline-block;background:#E3B34A;color:#2E251D;font:bold 12px/1 Arial,sans-serif;letter-spacing:2px;padding:7px 12px;margin:12px 0 10px">${esc(c.badge)}</div>
<div style="font-size:28px;line-height:1.2;font-weight:bold">${esc(c.head)}</div>${bar}</div>
<div style="padding:24px 24px 8px">
<p style="margin:0 0 14px">Hi ${esc(first)},</p>${body}
<p style="text-align:center;margin:22px 0"><a href="${link}" style="display:inline-block;background:#B4512C;color:#fff;padding:14px 24px;text-decoration:none;font-weight:bold;font-size:17px">${esc(c.cta)}</a></p>
<p style="margin:0 0 14px">${why}</p>
<p style="margin:0 0 18px">TownTales</p><p style="margin:0 0 18px"><a href="https://www.facebook.com/TownTalesCA/">Follow TownTales on Facebook</a></p></div>
${foot ? `<div style="border-top:1px solid #d8cfbd;padding:12px 24px;font-size:13px;color:#5b6770">${foot}</div>` : ""}
</div></div>`;
  const tail = r.requester ? (unsub ? `Don't want emails about the ${r.town_name} book? Unsubscribe: ${unsub}` : "") : `Don't want book emails for ${r.town_name}? Open your Following list and untick "Email me about the book", or unfollow: ${manage}`;
  const text = `${c.emoji} ${c.head}\n\nHi ${first},\n\n${c.lines.join("\n\n")}\n\n${c.cta}: ${link}\n\n${why.replace(/’/g, "'")}\nTownTales\n\n${tail}\n\nFollow TownTales on Facebook: https://www.facebook.com/TownTalesCA/`;
  return { html, text, subject: `${c.emoji} ${c.head}`, unsub };
}

function signupNotice(rows: any[]) {
  const what = (r: any) => {
    const q = [[r.qty_paperback, "paperback"], [r.qty_hardcover, "hardcover"], [r.qty_digital, "digital"]].filter((x) => Number(x[0]) > 0).map((x) => x[0] + " " + x[1]);
    return q.length ? q.join(", ") : `${r.copies || 1} × ${r.format || "not sure"}`;
  };
  const where = (r: any) => (r.kind === "rm" ? "RM of " : "") + r.place_name;
  const n = rows.length;
  const html = `<div style="font:16px/1.55 Georgia,serif;color:#1E2930;max-width:560px"><p><b>${n} new book sign-up${n === 1 ? "" : "s"}</b> on TownTales:</p><ul>` +
    rows.map((r) => `<li><b>${esc(r.name || "(no name)")}</b> &lt;${esc(r.email)}&gt; · ${esc(where(r))} · ${esc(what(r))}</li>`).join("") +
    `</ul><p><a href="${SITE}/#admin">Open the admin page</a> to email them.</p></div>`;
  const text = `${n} new book sign-up${n === 1 ? "" : "s"} on TownTales:\n\n` + rows.map((r) => `- ${r.name || "(no name)"} <${r.email}> · ${where(r)} · ${what(r)}`).join("\n") + `\n\nAdmin page: ${SITE}/#admin`;
  const towns = [...new Set(rows.map(where))];
  return { html, text, subject: `New book sign-up${n === 1 ? "" : "s"}: ${towns.slice(0, 3).join(", ")}${towns.length > 3 ? " +" + (towns.length - 3) : ""}` };
}

async function sendMail(to: string, m: { html: string; text: string; subject: string; unsub?: string }) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>", to: [to], reply_to: "towntalesinfo@gmail.com", subject: m.subject, html: m.html, text: m.text, ...(m.unsub ? { headers: { "List-Unsubscribe": `<${m.unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}) }),
  });
  if (!r.ok) throw new Error("Resend " + r.status + " " + (await r.text()).slice(0, 200));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const k = Deno.env.get("FOLLOW_NOTIFY_KEY");
  if (!k || req.headers.get("x-notify-key") !== k) return json({ error: "Bad key" }, 401);
  let b: any = {}; try { b = await req.json(); } catch { /* empty */ }
  try {
    if (b.action === "test") {
      const to = String(b.to || "").trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return json({ error: "Enter a valid email" }, 400);
      const slug = String(b.town || "").toLowerCase();
      const [t] = await fetch(SB + "/rest/v1/towns?select=slug,name&hidden=eq.false&limit=1" + (slug ? "&slug=eq." + encodeURIComponent(slug) : ""), { headers: H }).then((r) => r.json());
      if (!t) return json({ error: "No such town" }, 404);
      const progress = await rpc("book_progress", { p_town: t.slug }).then((r) => r.json()).catch(() => null);
      const stage = ["p50", "p75", "p90", "book", "big", "ready"].includes(b.stage) ? b.stage : "book";
      await sendMail(to, build({ town_slug: t.slug, town_name: t.name, stage, name: "Test", progress, requester: !!b.requester, unsub_token: null }));
      return json({ ok: true, sent: 1 });
    }
    if (b.action !== "send") return json({ error: "Unknown action" }, 400);
    const rows: Row[] = await rpc("follow_stage_pending", { p_limit: 40 }).then((r) => r.json());
    if (!Array.isArray(rows)) return json({ error: "Couldn't read the waiting list" }, 500);
    let sent = 0; const failed: string[] = [];
    for (const r of rows) {
      try {
        await sendMail(r.email, build(r));
        await rpc("follow_stage_mark", { p_event: r.event_id, p_user: r.user_id });
        sent++;
      } catch (e) { failed.push(String((e as Error).message).slice(0, 120)); if (/RESEND_API_KEY/.test(String((e as Error).message))) break; }
      await sleep(600);
    }
    // Dec 10 2026: people who asked for the book (not followers) get the progress steps too.
    const req2: any[] = await rpc("book_interest_stage_pending", { p_limit: 40 }).then((r) => r.json()).catch(() => []);
    for (const r of Array.isArray(req2) ? req2 : []) {
      try {
        await sendMail(r.email, build({ ...r, requester: true }));
        await rpc("book_interest_stage_mark", { p_event: r.event_id, p_email: r.email });
        sent++;
      } catch (e) { failed.push(String((e as Error).message).slice(0, 120)); if (/RESEND_API_KEY/.test(String((e as Error).message))) break; }
      await sleep(600);
    }
    // Dec 10 2026: one notice to Travis listing new book sign-ups.
    let notice = 0;
    try {
      const fresh: any[] = await rpc("book_signup_notice_pending", {}).then((r) => r.json());
      if (Array.isArray(fresh) && fresh.length) {
        await sendMail(Deno.env.get("ADMIN_NOTICE_TO") || "towntalesinfo@gmail.com", signupNotice(fresh));
        await rpc("book_signup_notice_mark", { p_ids: fresh.map((x) => x.id) });
        notice = fresh.length;
      }
    } catch (e) { failed.push("signup notice: " + String((e as Error).message).slice(0, 120)); }
    return json({ ok: failed.length === 0, sent, failed, notice, more: rows.length === 40 || (Array.isArray(req2) && req2.length === 40) });
  } catch (e) { return json({ error: String((e as Error).message || e).slice(0, 300) }, 500); }
});
