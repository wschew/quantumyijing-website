import { normalizeMarketingContact } from "../../lib/marketing-consent.js";

const firstRealCrmDate = "2026-11-01"; // Malaysia date stored in enquiries.submitted_date.
const firstRealConsentUtc = "2026-10-31 16:00:00";

const audience = `
  WITH recent_enquiries AS (
    SELECT id, name, email, phone FROM enquiries WHERE submitted_date >= ?5
  ), buyers AS (
    SELECT lower(trim(o.customer_email)) AS email, trim(o.customer_phone) AS phone
    FROM orders o
    JOIN order_items i ON i.order_id = o.id
    JOIN products p ON p.id = i.product_id
    WHERE p.sku = ?1 AND o.payment_status IN ('Paid', 'External')
  )
  SELECT DISTINCT lower(trim(mc.contact_value)) AS email
  FROM marketing_consents mc
  WHERE mc.channel = 'email' AND mc.status = 'opted_in'
    AND datetime(mc.consented_at) >= ?6
    AND EXISTS (SELECT 1 FROM recent_enquiries e WHERE lower(trim(e.email)) = lower(trim(mc.contact_value)))
    AND (?4 <> '27LN31' OR NOT EXISTS (
      SELECT 1 FROM recent_enquiries e
      WHERE lower(trim(e.email)) = lower(trim(mc.contact_value))
        AND (lower(trim(e.name)) = 'david' OR lower(trim(e.name)) LIKE 'david %')
    ))
    AND NOT EXISTS (
      SELECT 1 FROM recent_enquiries e
      JOIN course_registration_details r ON r.enquiry_id = e.id
      JOIN products p ON p.id = r.product_id
      WHERE p.sku = ?1 AND lower(trim(e.email)) = lower(trim(mc.contact_value))
    )
    AND NOT EXISTS (
      SELECT 1 FROM email_outreach_delivery d
      WHERE d.campaign_code = ?2 AND d.product_sku = ?1 AND d.email = lower(trim(mc.contact_value))
    )
    AND NOT EXISTS (
      SELECT 1 FROM buyers b
      WHERE b.email = lower(trim(mc.contact_value))
         OR (b.phone <> '' AND EXISTS (
           SELECT 1 FROM recent_enquiries e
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

const sender = "Quantum YiJing International Academy <info@quantumyijing.com>";
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const productionHost = "quantumyijing.com";
const seminarStarts = Date.parse("2026-12-20T13:00:00+08:00");

async function sendOutreach(db, apiKey, queryArgs, input, template) {
  const [sku, key] = queryArgs;
  const emails = Array.isArray(input.emails) ? [...new Set(input.emails)] : [];
  if (!emails.length || emails.length > 10 || emails.some(email => typeof email !== "string" || !emailPattern.test(email))) {
    return json({ error: "Select a batch of up to 10 eligible recipients." }, 400);
  }

  let sent = 0;
  let held = 0;
  for (const email of emails) {
    if (sku === "27LN31" && Date.now() >= seminarStarts) break;
    const token = crypto.randomUUID();
    // Claim the recipient in the same statement that rechecks consent and registration.
    const claim = await db.prepare(`
      INSERT OR IGNORE INTO email_outreach_delivery (campaign_code, product_sku, email, token)
      SELECT ?2, ?1, email, ?8 FROM (${audience}) WHERE email = ?7
    `).bind(...queryArgs, email, token).run();
    if (!claim.meta.changes) continue;

    const unsubscribe = `https://${productionHost}/api/email-outreach-unsubscribe?token=${token}`;
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
          "idempotency-key": `academy-outreach/${token}`
        },
        body: JSON.stringify({
          from: sender, to: [email], subject: template.subject,
          text: `${template.body}\n\nUnsubscribe from marketing emails: ${unsubscribe}`,
          headers: { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
        }),
        signal: AbortSignal.timeout(5000)
      });
      const delivery = await response.json();
      if (!response.ok || !delivery.id) throw new Error("Provider did not confirm acceptance.");
      await db.batch([
        db.prepare("UPDATE email_outreach_delivery SET provider_id = ? WHERE token = ?").bind(delivery.id, token),
        db.prepare(`
          INSERT INTO email_outreach_history (campaign_code, product_sku, email, status)
          VALUES (?, ?, ?, 'Sent')
          ON CONFLICT (campaign_code, product_sku, email) DO UPDATE SET
            status = 'Sent', recorded_at = CURRENT_TIMESTAMP
        `).bind(key, sku, email)
      ]);
      sent++;
    } catch {
      // Preserve the claim on uncertain delivery to prevent an accidental duplicate.
      held++;
      break;
    }
  }
  return { sent, held, skipped: emails.length - sent - held };
}

const json = (data, status = 200) => Response.json(data, {
  status, headers: { "cache-control": "no-store" }
});

export async function onRequest({ request, env }) {
  if (!env.ADMIN_TOKEN || request.headers.get("authorization") !== `Bearer ${env.ADMIN_TOKEN}`) {
    return json({ error: "Unauthorized." }, 401);
  }

  const db = env.ENQUIRIES_DB;
  if (!db) return json({ error: "CRM database unavailable." }, 503);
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

  const queryArgs = [sku, historyKey, step === "Reminder" ? 1 : 0, campaign, firstRealCrmDate, firstRealConsentUtc];
  const canSend = new URL(request.url).hostname === productionHost && Boolean(env.RESEND_API_KEY)
    && (sku !== "27LN31" || Date.now() < seminarStarts);

  let sendResult = null;
  if (method === "POST" && input.action === "send") {
    if (!canSend) return json({ error: "Sending is unavailable on this site or for this campaign." }, 403);
    const template = await db.prepare(`
      SELECT subject, body FROM email_outreach_templates
      WHERE campaign_code = ? AND product_sku = ? AND step = ?
    `).bind(campaign, sku, step).first();
    if (!template || input.subject !== template.subject || input.body !== template.body) {
      return json({ error: "Save and review the current email template before sending." }, 409);
    }
    sendResult = await sendOutreach(db, env.RESEND_API_KEY, queryArgs, input, template);
    if (sendResult instanceof Response) return sendResult;
  } else if (method === "POST" && input.action === "schedule") {
    const localTime = String(input.localTime || "");
    const scheduledAt = new Date(`${localTime}+08:00`);
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localTime)
      || !Number.isFinite(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()
      || new Date(scheduledAt.getTime() + 28800000).toISOString().slice(0, 16) !== localTime) {
      return json({ error: "Choose a valid future date and time in Malaysia time." }, 400);
    }
    const saved = await db.prepare(`
      SELECT 1 FROM email_outreach_templates WHERE campaign_code = ? AND product_sku = ? AND step = ?
    `).bind(campaign, sku, step).first();
    if (!saved) return json({ error: "Save the message template before setting a review time." }, 400);
    await db.prepare(`
      INSERT INTO email_outreach_schedules (campaign_code, product_sku, step, scheduled_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT (campaign_code, product_sku, step) DO UPDATE SET scheduled_at = excluded.scheduled_at
    `).bind(campaign, sku, step, scheduledAt.toISOString()).run();
  } else if (method === "POST" && input.action === "template") {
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
  } else if (method === "POST" && !input.action) {
    const email = normalizeMarketingContact("email", input.email);
    if (!emailPattern.test(email) || !["Sent", "Failed"].includes(input.status)) {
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
  } else if (method === "POST") {
    return json({ error: "Unknown outreach action." }, 400);
  }

  const [recipients, history, templates, schedules] = await db.batch([
    db.prepare(audience).bind(...queryArgs),
    db.prepare(`
      SELECT email, status, recorded_at FROM email_outreach_history
      WHERE campaign_code = ?1 AND product_sku = ?2
      UNION ALL
      SELECT email, 'Delivery needs review', NULL FROM email_outreach_delivery
      WHERE campaign_code = ?1 AND product_sku = ?2 AND provider_id IS NULL
      ORDER BY recorded_at DESC, email
    `).bind(historyKey, sku),
    db.prepare(`
      SELECT subject, body FROM email_outreach_templates
      WHERE campaign_code = ? AND product_sku = ? AND step = ?
    `).bind(campaign, sku, step),
    db.prepare(`
      SELECT scheduled_at FROM email_outreach_schedules
      WHERE campaign_code = ? AND product_sku = ? AND step = ?
    `).bind(campaign, sku, step)
  ]);
  return json({ recipients: recipients.results.filter(({ email }) => emailPattern.test(email)), sender, canSend, sendResult, history: history.results, scheduledAt: schedules.results[0]?.scheduled_at ?? null, template: templates.results[0] ?? (sku === "27LN31" ? seminarTemplates[step] : null) });
}
