CREATE TABLE IF NOT EXISTS smd_world_timed_hits (
  character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  hit_index integer NOT NULL CHECK (hit_index BETWEEN 1 AND 20),
  zone_id text NOT NULL,
  entity_id text NOT NULL,
  death_count integer NOT NULL,
  skill_id text NOT NULL,
  damage double precision NOT NULL CHECK (damage > 0),
  due_at timestamptz NOT NULL,
  PRIMARY KEY(character_id,request_id,hit_index)
);
CREATE INDEX IF NOT EXISTS smd_world_timed_hits_due_idx ON smd_world_timed_hits(due_at);
