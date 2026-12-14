// book-orders: public, Stripe-signed (STRIPE book webhook secret in BOOK_WEBHOOK_SECRET). Deploy with JWT checks off.
import { handle } from "./logic.ts";

Deno.serve(async (req) => {
  const { status, body } = await handle(req, {
    secret: Deno.env.get("BOOK_WEBHOOK_SECRET") ?? "",
    sb: Deno.env.get("SUPABASE_URL")!,
    key: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    mail: { key: Deno.env.get("RESEND_API_KEY") ?? "", from: Deno.env.get("BOOK_MAIL_FROM") || "TownTales <books@towntales.ca>", adminTo: Deno.env.get("ADMIN_NOTICE_TO") || "towntalesinfo@gmail.com" },
  });
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
});
