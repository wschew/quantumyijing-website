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
    AND (?3 = 0 OR EXISTS (
      SELECT 1 FROM email_outreach_history invited
      WHERE invited.campaign_code = ?4 AND invited.product_sku = ?1
        AND invited.email = lower(trim(mc.contact_value)) AND invited.status = 'Sent'
    ))
  ORDER BY email
`;

const seminarTemplates = {
  Invitation: {
    subject: "Invitation to the 2027 World Outlook Forecast",
    body: "Hello,\n\nJoin Master Chew for the 2027 World Outlook Forecast (27LN31) on 20 December 2026, 1–5 pm Malaysia time, on Zoom. The seminar is presented in Chinese.\n\nView the seminar details and register here:\nhttps://quantumyijing.com/funnel/27ln31/?aff=QY-A0008\n\nQuantum YiJing International Academy"
  },
  Reminder: {
    subject: "Reminder: 2027 World Outlook Forecast on 20 December",
    body: "Hello,\n\nThe 2027 World Outlook Forecast (27LN31) takes place on 20 December 2026, 1–5 pm Malaysia time, on Zoom. If you would like to attend, you can review the details and register here:\nhttps://quantumyijing.com/funnel/27ln31/?aff=QY-A0008\n\nQuantum YiJing International Academy"
  }
};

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

  const step = input.step || "Invitation";
  if (!["Invitation", "Reminder"].includes(step)) return json({ error: "Invalid campaign step." }, 400);
  const historyKey = step === "Invitation" ? campaign : `${campaign}:REMINDER`;

  if (method === "POST" && input.action === "template") {
    const subject = String(input.subject || "").trim();
    const body = String(input.body || "").trim();
    if (!subject || subject.length > 200 || /[\r\n]/.test(subject) || !body || body.length > 12000) {
      return json({ error: "Enter a subject and message within the field limits." }, 400);
    }
    await db.prepare(`
      INSERT INTO email_outreach_templates (campaign_code, product_sku, step, subject, body)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (campaign_code, product_sku, step) DO UPDATE SET
        subject = excluded.subject, body = excluded.body, updated_at = CURRENT_TIMESTAMP
    `).bind(campaign, sku, step, subject, body).run();
  } else if (method === "POST") {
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
    `).bind(historyKey, sku, email, input.status).run();
  }

  const [recipients, history, templates] = await db.batch([
    db.prepare(audience).bind(sku, historyKey, step === "Reminder" ? 1 : 0, campaign),
    db.prepare(`
      SELECT email, status, recorded_at FROM email_outreach_history
      WHERE campaign_code = ? AND product_sku = ?
      ORDER BY recorded_at DESC, email
    `).bind(historyKey, sku),
    db.prepare(`
      SELECT subject, body FROM email_outreach_templates
      WHERE campaign_code = ? AND product_sku = ? AND step = ?
    `).bind(campaign, sku, step)
  ]);
  return json({ recipients: recipients.results.filter(({ email }) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)), history: history.results, template: templates.results[0] ?? (sku === "27LN31" ? seminarTemplates[step] : null) });
}
