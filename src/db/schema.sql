CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  api_key TEXT UNIQUE NOT NULL,
  checklist_progress JSONB DEFAULT '{}',
  checklist_completed BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Migration for existing users table:
ALTER TABLE users ADD COLUMN IF NOT EXISTS checklist_progress JSONB DEFAULT '{}';
ALTER TABLE users ADD COLUMN IF NOT EXISTS checklist_completed BOOLEAN DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS github_access_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS github_username TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS github_avatar_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS alert_webhook_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS consumer_ttl_days INTEGER DEFAULT 30;

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_users_api_key ON users (api_key);

-- Seed default demo user if not present (password: password123, api_key: cg_secret_key_123)
INSERT INTO users (id, name, email, password_hash, api_key)
VALUES (
  '00000000-0000-0000-0000-000000000001',
  'Demo User',
  'demo@contractguard.io',
  '$2b$10$y04pXHbrsHLzjCPRqJ56ped6xyS7xgqT0y.qDdpPSfztk1LXnTjay',
  'cg_secret_key_123'
)
ON CONFLICT (email) DO NOTHING;

INSERT INTO users (id, name, email, password_hash, api_key)
VALUES (
  '00000000-0000-0000-0000-000000000002',
  'Bob Developer',
  'bob@contractguard.io',
  '$2b$10$y04pXHbrsHLzjCPRqJ56ped6xyS7xgqT0y.qDdpPSfztk1LXnTjay',
  'cg_live_bob_developer_key_456'
)
ON CONFLICT (email) DO NOTHING;

CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  repo_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Migration for existing services table: add user_id column if missing
ALTER TABLE services ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;

-- Backfill user_id for existing services
UPDATE services
SET user_id = '00000000-0000-0000-0000-000000000001'
WHERE user_id IS NULL;

-- Drop old global unique constraint on name if present
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'services_name_key'
  ) THEN
    ALTER TABLE services DROP CONSTRAINT services_name_key;
  END IF;
END $$;

-- Add per-user unique constraint on (user_id, name)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'services_user_id_name_unique'
  ) THEN
    ALTER TABLE services ADD CONSTRAINT services_user_id_name_unique UNIQUE (user_id, name);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_services_user_id ON services (user_id);

CREATE TABLE IF NOT EXISTS contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  interaction_type TEXT NOT NULL CHECK (interaction_type IN ('http_response','http_request','event')),
  version TEXT NOT NULL,
  schema JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (service_id, endpoint, interaction_type, version)
);

-- Migrate legacy contracts unique constraint to include interaction_type
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contracts_service_id_endpoint_version_key'
  ) THEN
    ALTER TABLE contracts DROP CONSTRAINT contracts_service_id_endpoint_version_key;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contracts_service_id_endpoint_interaction_type_version_key'
  ) THEN
    ALTER TABLE contracts
      ADD CONSTRAINT contracts_service_id_endpoint_interaction_type_version_key
      UNIQUE (service_id, endpoint, interaction_type, version);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_contracts_lookup ON contracts (service_id, endpoint, interaction_type, created_at DESC);

CREATE TABLE IF NOT EXISTS consumer_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consumer_service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  producer_service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  interaction_type TEXT NOT NULL,
  fields_used TEXT[] NOT NULL,
  field_timestamps JSONB DEFAULT '{}',
  last_reported_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (consumer_service_id, producer_service_id, endpoint, interaction_type)
);

ALTER TABLE consumer_usage ADD COLUMN IF NOT EXISTS field_timestamps JSONB DEFAULT '{}';

-- Migrate legacy consumer_usage unique constraint to include interaction_type
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'consumer_usage_consumer_service_id_producer_service_id_endpo_key'
  ) THEN
    ALTER TABLE consumer_usage DROP CONSTRAINT consumer_usage_consumer_service_id_producer_service_id_endpo_key;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'consumer_usage_unique_interaction'
  ) THEN
    ALTER TABLE consumer_usage
      ADD CONSTRAINT consumer_usage_unique_interaction
      UNIQUE (consumer_service_id, producer_service_id, endpoint, interaction_type);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  from_version TEXT,
  to_version TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('pass','fail')),
  diff_result JSONB NOT NULL,
  triggered_by TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
