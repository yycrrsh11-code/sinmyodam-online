CREATE TABLE IF NOT EXISTS smd_accounts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), google_sub text UNIQUE NOT NULL, display_name text NOT NULL, email text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), banned_until timestamptz);
CREATE TABLE IF NOT EXISTS smd_characters (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account_id uuid NOT NULL REFERENCES smd_accounts(id), name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 12), gender text NOT NULL CHECK(gender IN ('male','female')), created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS smd_character_name_unique ON smd_characters(lower(name));
CREATE TABLE IF NOT EXISTS smd_sessions (token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES smd_accounts(id), selected_character uuid REFERENCES smd_characters(id), expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS smd_notices (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('notices','maintenance','patches')), title text NOT NULL, body text NOT NULL, publish_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS smd_settings (key text PRIMARY KEY, value jsonb NOT NULL);
INSERT INTO smd_settings(key,value) VALUES ('maintenance','true'::jsonb) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS smd_admin_audit (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor uuid NOT NULL REFERENCES smd_accounts(id), action text NOT NULL, detail jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
