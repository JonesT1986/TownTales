// Family trees (Dec 4 2026): admin review.
//   tree-queue    → pending trees (with who sent them)
//   tree-moderate → publish | decline | save (optional title / placed_by edits)
// deno-lint-ignore-file no-explicit-any
import { sendMail, editUrl, treeLiveMail, editApprovedMail, SITE } from "./mail.ts";

type Ctx = { db: any; json: (b: unknown, s?: number) => Response };
const str = (v: unknown, max = 500) => (v == null ? "" : String(v)).slice(0, max);

async function mailTree(db: any, id: string, kind: "live" | "edit-live") {
  try {
    const { data: t } = await db.from("family_trees").select("id,town,title").eq("id", id).single();
    const { data: o } = await db.from("family_tree_orders").select("submitter_name,submitter_email,edit_key").eq("tree_id", id).single();
    if (!t || !o?.submitter_email || !o.edit_key) return;
    const page = `${SITE}/${t.town}/tree/${id}`;
    const mail = kind === "live" ? treeLiveMail(o.submitter_name, t.title, page, editUrl(id, o.edit_key)) : editApprovedMail(o.submitter_name, `the ${t.title} tree`, page);
    await sendMail(o.submitter_email, mail.subject, mail.html, mail.text);
  } catch (e) { console.error("tree mail failed", id, (e as Error).message); }
}

export async function treeQueue({ db, json }: Ctx, _body: any) {
  const pend = new Map<string, any>();
  { const { data } = await db.from("pending_edits").select("target_id,data").eq("kind", "tree"); for (const r of data ?? []) pend.set(r.target_id, r.data); }
  const ids = [...pend.keys()];
  const { data, error } = await db.from("family_trees").select("*, order:family_tree_orders(*)")
    .or(ids.length ? `status.eq.pending,id.in.(${ids.join(",")})` : "status.eq.pending").order("created_at").limit(100);
  if (error) return json({ error: error.message }, 500);
  return json({ trees: (data ?? []).map((t: any) => {
    const order = Array.isArray(t.order) ? t.order[0] : t.order;
    if (order) delete order.edit_key;                 // the secret never leaves the server
    return { ...t, order, pending: pend.get(t.id) ?? null };
  }) });
}

export async function treeModerate({ db, json }: Ctx, body: any) {
  const id = str(body.id, 60), act = str(body.action, 20);
  const { data: cur, error: e1 } = await db.from("family_trees").select("id,status").eq("id", id).single();
  if (e1 || !cur) return json({ error: e1?.message ?? "Not found" }, 404);
  const patch: any = {};
  const p = body.patch ?? {};
  if ("title" in p) { const t = str(p.title, 120).trim(); if (t) patch.title = t; }
  if ("placed_by" in p) patch.placed_by = str(p.placed_by, 200).trim() || null;
  if (act === "approve-edit" || act === "reject-edit") {
    const { data: pe } = await db.from("pending_edits").select("data").eq("target_id", id).maybeSingle();
    if (!pe) return json({ error: "There is no edit waiting for this tree." }, 400);
    if (act === "approve-edit") {
      const d = pe.data ?? {};
      if (!patch.title) patch.title = str(d.title, 120).trim() || undefined;
      if (!("placed_by" in p)) patch.placed_by = str(d.placed_by, 200).trim() || null;
      if (Array.isArray(d.people)) patch.people = d.people;   // already cleaned by the database function when it was saved
      const { error } = await db.from("family_trees").update(patch).eq("id", id);
      if (error) return json({ error: error.message }, 500);
    }
    await db.from("pending_edits").delete().eq("target_id", id);
    if (act === "approve-edit") await mailTree(db, id, "edit-live");
    return json({ ok: true, status: cur.status, edit: act === "approve-edit" ? "approved" : "rejected" });
  }
  if (act === "publish") { patch.status = "published"; patch.published_at = new Date().toISOString(); }
  else if (act === "decline") patch.status = "declined";
  else if (act !== "save") return json({ error: "action must be publish, decline, save, approve-edit or reject-edit" }, 400);
  const { error } = await db.from("family_trees").update(patch).eq("id", id);
  if (error) return json({ error: error.message }, 500);
  if (act === "publish" && cur.status !== "published") await mailTree(db, id, "live");
  return json({ ok: true, status: patch.status ?? cur.status });
}
