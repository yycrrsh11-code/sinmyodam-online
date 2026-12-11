CREATE TABLE IF NOT EXISTS smd_world_monster_templates (
  monster_id text PRIMARY KEY,
  max_hp double precision NOT NULL CHECK(max_hp>0),
  attack double precision NOT NULL CHECK(attack>=0),
  defense double precision NOT NULL CHECK(defense>=0),
  risk integer NOT NULL DEFAULT 0,
  interval_ms integer NOT NULL DEFAULT 2400,
  rank text NOT NULL DEFAULT '일반',
  category text NOT NULL DEFAULT 'other',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS smd_world_monster_spawns (
  zone_id text NOT NULL,
  entity_id text NOT NULL,
  monster_id text NOT NULL REFERENCES smd_world_monster_templates(monster_id),
  name text NOT NULL DEFAULT '',
  x double precision NOT NULL,
  y double precision NOT NULL,
  respawn_ms integer NOT NULL DEFAULT 15000,
  PRIMARY KEY(zone_id,entity_id)
);
CREATE INDEX IF NOT EXISTS smd_world_monster_spawns_zone_idx ON smd_world_monster_spawns(zone_id);
