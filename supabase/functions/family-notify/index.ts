// family-notify: called by the database every 10 minutes (header x-notify-key = FOLLOW_NOTIFY_KEY). Deploy with JWT checks off.
import { handle } from "./logic.ts";

Deno.serve(async (req) => {
  const { status, body } = await handle(req, {
    notifyKey: Deno.env.get("FOLLOW_NOTIFY_KEY") ?? "",
    sb: Deno.env.get("SUPABASE_URL")!,
    key: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    mail: { key: Deno.env.get("RESEND_API_KEY") ?? "", from: Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>" },
  });
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
});
