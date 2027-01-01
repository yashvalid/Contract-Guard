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
ALTER TABLE users ADD COLUMN IF NOT EXISTS stale_telemetry_days INTEGER DEFAULT 14;
ALTER TABLE users ADD COLUMN IF NOT EXISTS api_key_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_users_api_key ON users (api_key);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_api_key_hash ON users (api_key_hash) WHERE api_key_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  repo_url TEXT,
  owner_team TEXT,
  contact_email TEXT,
  slack_webhook_url TEXT,
  slack_channel TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Migration for existing services table: add user_id and ownership columns if missing
ALTER TABLE services ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE services ADD COLUMN IF NOT EXISTS owner_team TEXT;
ALTER TABLE services ADD COLUMN IF NOT EXISTS contact_email TEXT;
ALTER TABLE services ADD COLUMN IF NOT EXISTS slack_webhook_url TEXT;
ALTER TABLE services ADD COLUMN IF NOT EXISTS slack_channel TEXT;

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
  environment TEXT NOT NULL DEFAULT 'production',
  version TEXT NOT NULL,
  schema JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (service_id, endpoint, interaction_type, version, environment)
);

ALTER TABLE contracts ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'production';

-- Migrate legacy contracts unique constraint to include interaction_type and environment
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contracts_service_id_endpoint_version_key'
  ) THEN
    ALTER TABLE contracts DROP CONSTRAINT contracts_service_id_endpoint_version_key;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contracts_service_id_endpoint_interaction_type_version_key'
  ) THEN
    ALTER TABLE contracts DROP CONSTRAINT contracts_service_id_endpoint_interaction_type_version_key;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'contracts_service_id_endpoint_interaction_version_env_key'
  ) THEN
    ALTER TABLE contracts
      ADD CONSTRAINT contracts_service_id_endpoint_interaction_version_env_key
      UNIQUE (service_id, endpoint, interaction_type, version, environment);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_contracts_lookup ON contracts (service_id, endpoint, interaction_type, environment, created_at DESC);

CREATE TABLE IF NOT EXISTS consumer_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consumer_service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  producer_service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  interaction_type TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'production',
  fields_used TEXT[] NOT NULL,
  field_timestamps JSONB DEFAULT '{}',
  last_reported_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (consumer_service_id, producer_service_id, endpoint, interaction_type, environment)
);

ALTER TABLE consumer_usage ADD COLUMN IF NOT EXISTS field_timestamps JSONB DEFAULT '{}';
ALTER TABLE consumer_usage ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'production';

-- Migrate legacy consumer_usage unique constraint to include interaction_type and environment
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'consumer_usage_consumer_service_id_producer_service_id_endpo_key'
  ) THEN
    ALTER TABLE consumer_usage DROP CONSTRAINT consumer_usage_consumer_service_id_producer_service_id_endpo_key;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'consumer_usage_unique_interaction'
  ) THEN
    ALTER TABLE consumer_usage DROP CONSTRAINT consumer_usage_unique_interaction;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'consumer_usage_unique_interaction_env'
  ) THEN
    ALTER TABLE consumer_usage
      ADD CONSTRAINT consumer_usage_unique_interaction_env
      UNIQUE (consumer_service_id, producer_service_id, endpoint, interaction_type, environment);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_consumer_usage_producer_env ON consumer_usage (producer_service_id, environment, last_reported_at DESC);

CREATE TABLE IF NOT EXISTS checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'production',
  from_version TEXT,
  to_version TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('pass','fail')),
  diff_result JSONB NOT NULL,
  triggered_by TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE checks ADD COLUMN IF NOT EXISTS environment TEXT NOT NULL DEFAULT 'production';

CREATE INDEX IF NOT EXISTS idx_checks_lookup ON checks (service_id, environment, endpoint, created_at DESC);

CREATE TABLE IF NOT EXISTS runtime_drifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  consumer_service TEXT NOT NULL,
  producer_service TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  interaction_type TEXT NOT NULL DEFAULT 'http_response',
  environment TEXT NOT NULL DEFAULT 'production',
  contract_version TEXT,
  kind TEXT NOT NULL,
  path TEXT NOT NULL,
  expected TEXT,
  actual TEXT,
  occurrences INTEGER NOT NULL DEFAULT 1,
  first_seen_at TIMESTAMPTZ DEFAULT now(),
  last_seen_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (user_id, consumer_service, producer_service, endpoint, interaction_type, environment, kind, path)
);

CREATE INDEX IF NOT EXISTS idx_runtime_drifts_user_env ON runtime_drifts (user_id, environment, last_seen_at DESC);
