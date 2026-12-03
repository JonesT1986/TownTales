// Family trees (Dec 4 2026): admin review.
//   tree-queue    → pending trees (with who sent them)
//   tree-moderate → publish | decline | save (optional title / placed_by edits)
// deno-lint-ignore-file no-explicit-any
type Ctx = { db: any; json: (b: unknown, s?: number) => Response };
const str = (v: unknown, max = 500) => (v == null ? "" : String(v)).slice(0, max);

export async function treeQueue({ db, json }: Ctx, _body: any) {
  const { data, error } = await db.from("family_trees").select("*, order:family_tree_orders(*)").eq("status", "pending").order("created_at").limit(100);
  if (error) return json({ error: error.message }, 500);
  return json({ trees: (data ?? []).map((t: any) => ({ ...t, order: Array.isArray(t.order) ? t.order[0] : t.order })) });
}

export async function treeModerate({ db, json }: Ctx, body: any) {
  const id = str(body.id, 60), act = str(body.action, 20);
  const { data: cur, error: e1 } = await db.from("family_trees").select("id,status").eq("id", id).single();
  if (e1 || !cur) return json({ error: e1?.message ?? "Not found" }, 404);
  const patch: any = {};
  const p = body.patch ?? {};
  if ("title" in p) { const t = str(p.title, 120).trim(); if (t) patch.title = t; }
  if ("placed_by" in p) patch.placed_by = str(p.placed_by, 200).trim() || null;
  if (act === "publish") { patch.status = "published"; patch.published_at = new Date().toISOString(); }
  else if (act === "decline") patch.status = "declined";
  else if (act !== "save") return json({ error: "action must be publish, decline or save" }, 400);
  const { error } = await db.from("family_trees").update(patch).eq("id", id);
  return error ? json({ error: error.message }, 500) : json({ ok: true, status: patch.status ?? cur.status });
}
