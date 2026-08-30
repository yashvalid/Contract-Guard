CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  repo_url TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS contracts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  interaction_type TEXT NOT NULL CHECK (interaction_type IN ('http_response','http_request','event')),
  version TEXT NOT NULL,
  schema JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (service_id, endpoint, version)
);

CREATE INDEX IF NOT EXISTS idx_contracts_lookup ON contracts (service_id, endpoint, created_at DESC);

CREATE TABLE IF NOT EXISTS consumer_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consumer_service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  producer_service_id UUID REFERENCES services(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  interaction_type TEXT NOT NULL,
  fields_used TEXT[] NOT NULL,
  last_reported_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (consumer_service_id, producer_service_id, endpoint)
);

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
