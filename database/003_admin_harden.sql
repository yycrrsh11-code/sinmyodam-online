ALTER TABLE smd_admin_audit ADD COLUMN IF NOT EXISTS actor_email text;
ALTER TABLE smd_admin_audit ADD COLUMN IF NOT EXISTS target_type text;
ALTER TABLE smd_admin_audit ADD COLUMN IF NOT EXISTS target_id text;
ALTER TABLE smd_admin_audit ALTER COLUMN actor DROP NOT NULL;
UPDATE smd_admin_audit SET actor_email='system' WHERE actor_email IS NULL;
ALTER TABLE smd_admin_audit ALTER COLUMN actor_email SET DEFAULT 'system';
ALTER TABLE smd_admin_content ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS smd_admin_sessions_expiry_idx ON smd_admin_sessions(expires_at) WHERE revoked_at IS NULL;
