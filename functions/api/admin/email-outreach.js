import { normalizeMarketingContact } from "../../lib/marketing-consent.js";

const audience = `
  WITH buyers AS (
    SELECT lower(trim(o.customer_email)) AS email, trim(o.customer_phone) AS phone
    FROM orders o
    JOIN order_items i ON i.order_id = o.id
    JOIN products p ON p.id = i.product_id
    WHERE p.sku = ?1 AND o.payment_status IN ('Paid', 'External')
  )
  SELECT DISTINCT lower(trim(mc.contact_value)) AS email
  FROM marketing_consents mc
  WHERE mc.channel = 'email' AND mc.status = 'opted_in'
    AND EXISTS (SELECT 1 FROM enquiries e WHERE lower(trim(e.email)) = lower(trim(mc.contact_value)))
    AND NOT EXISTS (
      SELECT 1 FROM buyers b
      WHERE b.email = lower(trim(mc.contact_value))
         OR (b.phone <> '' AND EXISTS (
           SELECT 1 FROM enquiries e
           WHERE lower(trim(e.email)) = lower(trim(mc.contact_value))
             AND replace(replace(replace(trim(e.phone), '+', ''), ' ', ''), '-', '')
               = replace(replace(replace(b.phone, '+', ''), ' ', ''), '-', '')
         ))
    )
    AND NOT EXISTS (
      SELECT 1 FROM email_outreach_history h
      WHERE h.campaign_code = ?2 AND h.product_sku = ?1
        AND h.email = lower(trim(mc.contact_value)) AND h.status = 'Sent'
    )
  ORDER BY email
`;

const json = (data, status = 200) => Response.json(data, {
  status, headers: { "cache-control": "no-store" }
});

export async function onRequest({ request, env }) {
  if (!env.ADMIN_TOKEN || request.headers.get("authorization") !== `Bearer ${env.ADMIN_TOKEN}`) {
    return json({ error: "Unauthorized." }, 401);
  }

  const db = env.ENQUIRIES_DB;
  const method = request.method;
  if (!["GET", "POST"].includes(method)) return json({ error: "Method not allowed." }, 405);
  const input = method === "GET"
    ? Object.fromEntries(new URL(request.url).searchParams)
    : await request.json().catch(() => null);
  const campaign = String(input?.campaign || "").trim().toUpperCase();
  const sku = String(input?.sku || "").trim().toUpperCase();
  const validCode = /^[A-Z0-9][A-Z0-9_-]{0,99}$/;
  if (!validCode.test(campaign) || !validCode.test(sku)) {
    return json({ error: "Enter a campaign code and product SKU." }, 400);
  }
  if (!await db.prepare("SELECT 1 FROM products WHERE sku = ?").bind(sku).first()) {
    return json({ error: "Product SKU not found." }, 404);
  }

  if (method === "POST") {
    const email = normalizeMarketingContact("email", input.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !["Sent", "Failed"].includes(input.status)) {
      return json({ error: "Enter a valid email and send result." }, 400);
    }
    // Record an observed send result even if the recipient has since registered or opted out.
    await db.prepare(`
      INSERT INTO email_outreach_history (campaign_code, product_sku, email, status)
      VALUES (?, ?, ?, ?)
      ON CONFLICT (campaign_code, product_sku, email) DO UPDATE SET
        status = excluded.status, recorded_at = CURRENT_TIMESTAMP
      WHERE email_outreach_history.status <> 'Sent'
    `).bind(campaign, sku, email, input.status).run();
  }

  const [recipients, history] = await db.batch([
    db.prepare(audience).bind(sku, campaign),
    db.prepare(`
      SELECT email, status, recorded_at FROM email_outreach_history
      WHERE campaign_code = ? AND product_sku = ?
      ORDER BY recorded_at DESC, email
    `).bind(campaign, sku)
  ]);
  return json({ recipients: recipients.results.filter(({ email }) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)), history: history.results });
}
