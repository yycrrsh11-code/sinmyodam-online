ALTER TABLE smd_accounts ADD COLUMN IF NOT EXISTS chat_banned_until timestamptz;
CREATE TABLE IF NOT EXISTS smd_admin_user_notes (
  account_id uuid PRIMARY KEY REFERENCES smd_accounts(id) ON DELETE CASCADE,
  note text NOT NULL DEFAULT '', updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS smd_admin_character_data (
  character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
  stats jsonb NOT NULL DEFAULT '{}'::jsonb,
  training jsonb NOT NULL DEFAULT '{}'::jsonb,
  equipment jsonb NOT NULL DEFAULT '{}'::jsonb,
  companion jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS smd_admin_ops_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL, actor_email text, account_id uuid REFERENCES smd_accounts(id) ON DELETE SET NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS smd_admin_ops_log_created_idx ON smd_admin_ops_log(created_at DESC);
CREATE INDEX IF NOT EXISTS smd_admin_login_log_created_idx ON smd_admin_login_log(created_at DESC);
INSERT INTO smd_admin_settings(key,value) VALUES
 ('maintenance_message','"서버 점검 중입니다."'::jsonb),
 ('maintenance_until','null'::jsonb),
 ('game_version','"0.1.0-integration"'::jsonb)
ON CONFLICT(key) DO NOTHING;
