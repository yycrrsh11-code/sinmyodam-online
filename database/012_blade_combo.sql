CREATE TABLE IF NOT EXISTS smd_character_blade_combo (
  character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
  combo_id text NOT NULL,
  zone_id text NOT NULL,
  target_id text NOT NULL,
  death_count integer NOT NULL,
  weapon_id text NOT NULL,
  damage double precision NOT NULL CHECK (damage >= 0),
  remaining integer NOT NULL CHECK (remaining BETWEEN 0 AND 4),
  step integer NOT NULL CHECK (step BETWEEN 1 AND 5),
  next_at_ms bigint NOT NULL,
  expires_at_ms bigint NOT NULL,
  last_result jsonb
);
