CREATE TABLE IF NOT EXISTS smd_companion_attack_state (
 character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
 companion_id text NOT NULL,
 monster_id text NOT NULL,
 attack_count integer NOT NULL DEFAULT 0,
 reserve double precision NOT NULL DEFAULT 0,
 next_special_ms bigint NOT NULL DEFAULT 0,
 next_attack_ms bigint NOT NULL DEFAULT 0,
 PRIMARY KEY(character_id,companion_id)
);
ALTER TABLE smd_world_timed_hits ADD COLUMN IF NOT EXISTS companion_meta jsonb;
