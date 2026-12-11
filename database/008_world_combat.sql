CREATE TABLE IF NOT EXISTS smd_character_combat_cooldowns (
  character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
  last_basic_at timestamptz NOT NULL DEFAULT '-infinity'
);
CREATE TABLE IF NOT EXISTS smd_world_combat_requests (
  character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(character_id,request_id)
);
CREATE INDEX IF NOT EXISTS smd_world_combat_requests_created_idx ON smd_world_combat_requests(created_at);
CREATE TABLE IF NOT EXISTS smd_character_skill_cooldowns (
  character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
  skill_id text NOT NULL,
  next_at timestamptz NOT NULL,
  PRIMARY KEY(character_id,skill_id)
);
ALTER TABLE smd_world_entities ADD COLUMN IF NOT EXISTS paralyzed_until timestamptz;
