const { neon } = require('@neondatabase/serverless');
const sql = neon(process.env.DATABASE_URL);
async function setup(){
  await sql`CREATE TABLE IF NOT EXISTS customers (id BIGSERIAL PRIMARY KEY, first_name TEXT NOT NULL, last_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, address TEXT, city TEXT, state TEXT, zip TEXT, authorize_customer_profile_id TEXT, authorize_payment_profile_id TEXT, affiliate_id TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`CREATE TABLE IF NOT EXISTS orders (id BIGSERIAL PRIMARY KEY, customer_id BIGINT REFERENCES customers(id), product_id TEXT NOT NULL, product_name TEXT NOT NULL, amount NUMERIC(10,2) NOT NULL, status TEXT NOT NULL, transaction_id TEXT, auth_code TEXT, response_message TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`CREATE TABLE IF NOT EXISTS traffic_events (id BIGSERIAL PRIMARY KEY, session_id TEXT, event_type TEXT NOT NULL, path TEXT, affiliate_id TEXT, device TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`CREATE TABLE IF NOT EXISTS traffic_spend (id BIGSERIAL PRIMARY KEY, spend_date DATE NOT NULL, source TEXT, amount NUMERIC(10,2) NOT NULL, notes TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`ALTER TABLE traffic_spend ADD COLUMN IF NOT EXISTS clicks INTEGER NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE traffic_spend ADD COLUMN IF NOT EXISTS impressions INTEGER NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS gateway TEXT NOT NULL DEFAULT 'authorize_net'`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS response_code TEXT`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS refunded_amount NUMERIC(10,2) NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS refund_status TEXT`;
  await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`;
  await sql`CREATE TABLE IF NOT EXISTS happ_automations (id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, channel TEXT NOT NULL, delay_minutes INTEGER NOT NULL DEFAULT 0, subject TEXT, message TEXT NOT NULL, enabled BOOLEAN NOT NULL DEFAULT FALSE, trigger_event TEXT NOT NULL DEFAULT 'opt_in', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  await sql`CREATE INDEX IF NOT EXISTS happ_orders_created_idx ON orders(created_at)`;
  await sql`CREATE INDEX IF NOT EXISTS happ_events_created_idx ON traffic_events(created_at)`;
}
module.exports = { sql, setup };
