CREATE TABLE IF NOT EXISTS email_outreach_delivery (
  campaign_code TEXT NOT NULL,
  product_sku TEXT NOT NULL,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  provider_id TEXT,
  PRIMARY KEY (campaign_code, product_sku, email)
);
