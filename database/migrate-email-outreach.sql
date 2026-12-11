CREATE TABLE IF NOT EXISTS email_outreach_history (
  campaign_code TEXT NOT NULL,
  product_sku TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Sent', 'Failed')),
  recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (campaign_code, product_sku, email)
);
