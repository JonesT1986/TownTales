// login-code (Dec 22 2026): emails a short log-in code so nobody needs a password. New emails get an account.
// POST {email}. Public (JWT checks off): limits live in the database (login_code_allow). The code is made and checked by
// Supabase Auth itself; the site finishes with auth.verifyOtp({ email, token, type: "email" }). Codes are never logged or returned.
const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": "application/json" };
const OK_ORIGIN = /^https:\/\/((www\.)?towntales\.ca|towntales-[a-z0-9-]+-jonest1986s-projects\.vercel\.app)$/;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const cors = { "Access-Control-Allow-Origin": OK_ORIGIN.test(origin) ? origin : "https://www.towntales.ca", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" };
  const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST" || !OK_ORIGIN.test(origin)) return json({ error: "Not allowed" }, 403);
  let email = "";
  try { email = String((await req.json()).email || "").trim().toLowerCase(); } catch { /* handled below */ }
  if (email.length > 200 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Please enter a valid email address." }, 400);
  try {
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim().slice(0, 60);
    const a = await fetch(SB + "/rest/v1/rpc/login_code_allow", { method: "POST", headers: H, body: JSON.stringify({ p_email: email, p_ip: ip }) });
    if (!a.ok) throw new Error("limit check " + a.status);
    if ((await a.json()) !== true) return json({ error: "That's a lot of codes. Please wait 15 minutes, then try again." }, 429);

    const g = await fetch(SB + "/auth/v1/admin/generate_link", { method: "POST", headers: H, body: JSON.stringify({ type: "magiclink", email }) });
    const link = await g.json().catch(() => ({}));
    const code = String(link.email_otp || link.properties?.email_otp || "");
    if (!g.ok || !/^\d{6,10}$/.test(code)) throw new Error("generate_link " + g.status);

    const key = Deno.env.get("RESEND_API_KEY"); if (!key) throw new Error("RESEND_API_KEY is not set");
    const html = `<div style="background:#FBF4E4;padding:24px 12px;font:17px/1.55 Georgia,serif;color:#1E2930"><div style="max-width:520px;margin:0 auto;background:#fff;border:2px solid #2E251D;padding:26px 24px;text-align:center">
<p style="margin:0 0 6px;font-size:20px;font-weight:bold">Your TownTales code</p>
<p style="margin:10px 0 14px;font:bold 36px/1.2 'Courier New',monospace;letter-spacing:6px">${code}</p>
<p style="margin:0 0 14px">Go back to the TownTales page and type this code to continue. It works once and expires within an hour.</p>
<p style="margin:0;font-size:14px;color:#5b6770">If you didn't ask for this, ignore this email. Never give the code to anyone.</p></div></div>`;
    const m = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({ from: Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>", to: [email], reply_to: "towntalesinfo@gmail.com", subject: `${code} is your TownTales code`, html,
        text: `Your TownTales code is ${code}\n\nGo back to the TownTales page and type this code to continue. It works once and expires within an hour.\n\nIf you didn't ask for this, ignore this email. Never give the code to anyone.` }) });
    if (!m.ok) throw new Error("Resend " + m.status);
    return json({ ok: true });
  } catch (e) {
    console.error("login-code", String((e as Error).message || e).slice(0, 200));
    return json({ error: "We couldn't send a code just now. Please try again in a minute." }, 500);
  }
});
