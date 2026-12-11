CREATE TABLE IF NOT EXISTS email_outreach_templates (
  campaign_code TEXT NOT NULL,
  product_sku TEXT NOT NULL,
  step TEXT NOT NULL CHECK (step IN ('Invitation', 'Reminder')),
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (campaign_code, product_sku, step)
);
