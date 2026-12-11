CREATE TABLE IF NOT EXISTS smd_character_bell_charge (
  character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
  charge double precision NOT NULL DEFAULT 0 CHECK (charge >= 0 AND charge <= 100),
  active_until_ms bigint NOT NULL DEFAULT 0,
  cooldown_until_ms bigint NOT NULL DEFAULT 0
);
