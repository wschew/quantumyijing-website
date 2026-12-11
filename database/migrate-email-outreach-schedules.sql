CREATE TABLE IF NOT EXISTS email_outreach_schedules (
  campaign_code TEXT NOT NULL,
  product_sku TEXT NOT NULL,
  step TEXT NOT NULL CHECK (step IN ('Invitation', 'Reminder')),
  scheduled_at TEXT NOT NULL,
  PRIMARY KEY (campaign_code, product_sku, step)
);
