// "Send me my edit link again" (public, guarded). Always answers the same thing so it can't be used to find out who has ordered.
// At most 3 emails per address per hour. Needs the Dec 5 migration (edit_key columns, edit_link_requests table).
// deno-lint-ignore-file no-explicit-any
import { sendMail, editUrl, linksMail } from "./mail.ts";

type Ctx = { db: any; json: (b: unknown, s?: number) => Response };
const OK = { ok: true, message: "If we have an order or tree under that address, we've emailed the link." };

export async function editLink({ db, json }: Ctx, body: any) {
  const email = String(body?.email ?? "").trim().toLowerCase().slice(0, 200);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(OK);
  try {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { count } = await db.from("edit_link_requests").select("email", { count: "exact", head: true }).eq("email", email).gte("at", since);
    if ((count ?? 0) >= 3) return json(OK);
    await db.from("edit_link_requests").insert({ email });
    const items: { label: string; edit: string }[] = [];
    const { data: ho } = await db.from("honour_orders").select("honour_id,edit_key,page:honour_pages(status,memorial_id,memorial:memorials(name))").eq("purchaser_email", email).limit(20);
    for (const r of ho ?? []) {
      const pg = Array.isArray(r.page) ? r.page[0] : r.page; if (!pg || pg.status === "declined") continue;
      const m = Array.isArray(pg.memorial) ? pg.memorial[0] : pg.memorial;
      items.push({ label: `Honour Page for ${m?.name ?? "your family member"}`, edit: editUrl(r.honour_id, r.edit_key) });
    }
    const { data: to } = await db.from("family_tree_orders").select("tree_id,edit_key,tree:family_trees(status,title)").eq("submitter_email", email).limit(20);
    for (const r of to ?? []) {
      const t = Array.isArray(r.tree) ? r.tree[0] : r.tree; if (!t || t.status === "declined") continue;
      items.push({ label: `Family tree: ${t.title}`, edit: editUrl(r.tree_id, r.edit_key) });
    }
    if (items.length) { const m = linksMail(items); await sendMail(email, m.subject, m.html, m.text); }
  } catch (e) { console.error("edit-link failed", (e as Error).message); }
  return json(OK);
}
