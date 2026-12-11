import { setMarketingConsent } from "../lib/marketing-consent.js";

export async function onRequest({ request, env }) {
  const token = new URL(request.url).searchParams.get("token") || "";
  const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
  if (!/^[a-f0-9-]{36}$/.test(token)) return new Response("Invalid unsubscribe link.", { status: 400, headers });
  if (request.method === "GET") {
    return new Response(
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Unsubscribe</title><h1>Quantum YiJing email preferences</h1><form method="post"><button>Unsubscribe from marketing emails</button></form></html>',
      { headers: { ...headers, "content-type": "text/html; charset=utf-8" } }
    );
  }
  if (request.method !== "POST") return new Response(null, { status: 405, headers });
  const db = env.ENQUIRIES_DB;
  const row = await db.prepare("SELECT email FROM email_outreach_delivery WHERE token = ?").bind(token).first();
  if (!row) return new Response("Invalid unsubscribe link.", { status: 404, headers });
  await setMarketingConsent({
    db, channel: "email", contactValue: row.email, status: "opted_out", source: "email-outreach-unsubscribe"
  });
  return new Response("You have unsubscribed from Quantum YiJing marketing emails.", { headers });
}
