CREATE TABLE IF NOT EXISTS github_connections (
  user_id TEXT PRIMARY KEY, login TEXT NOT NULL, account_id TEXT NOT NULL,
  token_encrypted TEXT NOT NULL, scopes TEXT[] NOT NULL DEFAULT '{}',
  repositories JSONB NOT NULL DEFAULT '[]', expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'reconnect')),
  checked_at TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS connection_oauth_states (
  state_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, verifier_encrypted TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE connection_oauth_states ADD COLUMN IF NOT EXISTS claimed BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE IF NOT EXISTS connector_pairings (
  secret_hash TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL, user_id TEXT, expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS connector_devices (
  id UUID PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL,
  secret_hash TEXT NOT NULL UNIQUE, last_seen_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_connector_devices_owner ON connector_devices (user_id);
CREATE TABLE IF NOT EXISTS machine_profiles (
  id UUID PRIMARY KEY, user_id TEXT NOT NULL,
  device_id UUID NOT NULL REFERENCES connector_devices(id) ON DELETE CASCADE,
  name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('local', 'ssh')),
  directory TEXT NOT NULL, host TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE, check_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_machine_default ON machine_profiles (user_id) WHERE is_default;
CREATE INDEX IF NOT EXISTS idx_machine_owner ON machine_profiles (user_id);
CREATE TABLE IF NOT EXISTS connector_checks (
  id UUID PRIMARY KEY, user_id TEXT NOT NULL,
  device_id UUID NOT NULL REFERENCES connector_devices(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES machine_profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'complete')),
  success BOOLEAN, message TEXT, expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_connector_checks_queue ON connector_checks (device_id, created_at) WHERE status = 'queued';
CREATE TABLE IF NOT EXISTS connection_rate_limits (
  key TEXT NOT NULL, bucket BIGINT NOT NULL, count INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL, PRIMARY KEY (key, bucket)
);
