CREATE TABLE IF NOT EXISTS smd_character_runtime (
  character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
  zone_id text NOT NULL DEFAULT 'field',
  hp double precision NOT NULL DEFAULT 1 CHECK(hp>=0),
  max_hp double precision NOT NULL DEFAULT 1 CHECK(max_hp>0),
  mp double precision NOT NULL DEFAULT 0 CHECK(mp>=0),
  max_mp double precision NOT NULL DEFAULT 0 CHECK(max_mp>=0),
  combat_state text NOT NULL DEFAULT 'idle',
  target_id text,
  x double precision NOT NULL DEFAULT 0,
  y double precision NOT NULL DEFAULT 0,
  direction smallint NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS smd_world_entities (
  zone_id text NOT NULL,
  entity_id text NOT NULL,
  monster_id text NOT NULL DEFAULT '',
  name text NOT NULL DEFAULT '',
  x double precision NOT NULL,
  y double precision NOT NULL,
  hp double precision NOT NULL CHECK(hp>=0),
  max_hp double precision NOT NULL CHECK(max_hp>0),
  death_count integer NOT NULL DEFAULT 0,
  respawn_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(zone_id,entity_id)
);
CREATE INDEX IF NOT EXISTS smd_world_entities_zone_update_idx ON smd_world_entities(zone_id,updated_at);
