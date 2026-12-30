// family-contact: "Message this family" on a family tree. Deploy with JWT checks off (visitors don't need an account).
import { handle } from "./logic.ts";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const { status, body } = await handle(req, {
    sb: Deno.env.get("SUPABASE_URL")!,
    key: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    mail: { key: Deno.env.get("RESEND_API_KEY") ?? "", from: Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>" },
  });
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
});
