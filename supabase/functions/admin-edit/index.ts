// admin-edit (Dec 8 2026): fix the title, date, story or source of an upload that is still waiting for review.
// POST JSON with header x-admin-key (same key as the api function): {id, fields:{title,date_label,body,source}}.
// Only items with status 'pending' can be changed. Kept separate from the big "api" function on purpose.
// deno-lint-ignore-file no-explicit-any
const SB = Deno.env.get("SUPABASE_URL")!;
const SK = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-admin-key, authorization, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const ak = Deno.env.get("TOWNTALES_ADMIN_KEY");
  if (!ak || req.headers.get("x-admin-key") !== ak) return json({ error: "Bad admin key" }, 401);
  let b: any = {}; try { b = await req.json(); } catch { return json({ error: "Body must be JSON" }, 400); }
  const id = String(b.id ?? "");
  if (!UUID.test(id)) return json({ error: "id required" }, 400);
  const f = b.fields && typeof b.fields === "object" ? b.fields : {};
  const patch: Record<string, unknown> = {};
  const txt = (k: string, max: number) => { if (typeof f[k] === "string") patch[k] = f[k].trim().slice(0, max); };
  txt("title", 300); txt("body", 20000); txt("date_label", 60); txt("source", 500);
  if (patch.title === "") return json({ error: "The title can't be empty." }, 400);
  if ("date_label" in patch) { const m = String(patch.date_label).match(/\b(1[6-9]\d\d|20\d\d)\b/); patch.year = m ? +m[1] : null; }
  if (!Object.keys(patch).length) return json({ error: "Nothing to change." }, 400);
  const r = await fetch(SB + "/rest/v1/items?id=eq." + id + "&status=eq.pending&select=id,title,body,date_label,source,year", {
    method: "PATCH",
    headers: { apikey: SK, Authorization: "Bearer " + SK, "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify(patch),
  });
  if (!r.ok) return json({ error: (await r.text()).slice(0, 300) }, 500);
  const rows = await r.json();
  return rows.length ? json({ ok: true, item: rows[0] }) : json({ error: "That item isn't waiting for review any more." }, 404);
});
