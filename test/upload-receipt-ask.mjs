// The receipt email asks who owns the photo only when someone said "I'm not sure". Sends nothing.  node test/upload-receipt-ask.mjs
import { readFileSync, writeFileSync } from "node:fs"; import assert from "node:assert"; import { stripTypeScriptTypes } from "node:module";
const js = stripTypeScriptTypes(readFileSync(new URL("../supabase/functions/upload-receipt/index.ts", import.meta.url), "utf8"));
const env = { FOLLOW_NOTIFY_KEY: "k", RESEND_API_KEY: "r", SUPABASE_URL: "http://db", SUPABASE_SERVICE_ROLE_KEY: "s" };
let handler, rows, mails = [];
globalThis.fetch = async (u, o) => { if (u.includes("resend")) { mails.push(JSON.parse(o.body)); return new Response("{}"); } return new Response(JSON.stringify(u.includes("pending") ? rows : null)); };
new Function("Deno", js)({ env: { get: (n) => env[n] }, serve: (h) => (handler = h) });
const base = { key: "a", email: "x@example.com", town_slug: "napanee-on", town_name: "Napanee", name: "Pat Smith", code: "ABC", n: 1 };
const run = async (r) => { rows = [r]; mails = []; const q = await handler(new Request("http://x", { method: "POST", headers: { "x-notify-key": "k" }, body: '{"action":"send"}' })); assert.equal((await q.json()).sent, 1); return mails[0]; };
for (const asks of [undefined, null, []]) { const m = await run({ ...base, asks }); assert(!/quick question/i.test(m.html + m.text + m.subject)); assert.equal(m.subject, "We got your upload for Napanee"); }
let m = await run({ ...base, asks: ["Main <b>Street"] });
assert(/One quick question/.test(m.subject) && /Main &lt;b&gt;Street/.test(m.html) && !/Main <b>/.test(m.html) && /who owns it,/.test(m.text)); assert.equal(m.reply_to, "towntalesinfo@gmail.com");
if (process.argv[2]) writeFileSync(process.argv[2], m.html); console.log(m.subject + "\n" + m.text);
m = await run({ ...base, n: 7, asks: ["1", "2", "3", "4", "5", "6", "7"] }); assert(/and 2 more/.test(m.text) && /who owns them,/.test(m.text));
console.log("upload-receipt-ask: pass");
