-- Staged companion cutover: legacy saves cannot replace this independent state.
CREATE TABLE IF NOT EXISTS smd_companion_authority (
 character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0),
 owned jsonb NOT NULL CHECK(jsonb_typeof(owned)='object'),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS smd_companion_actions (
 character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
 action_id text NOT NULL,
 result jsonb NOT NULL,
 PRIMARY KEY(character_id,action_id)
);
CREATE TABLE IF NOT EXISTS smd_companion_kill_rewards (
 zone_id text NOT NULL,
 entity_id text NOT NULL,
 death_count integer NOT NULL CHECK(death_count>0),
 character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
 companion_id text NOT NULL,
 monster_id text NOT NULL,
 rewards jsonb NOT NULL CHECK(jsonb_typeof(rewards)='array'),
 created_at timestamptz NOT NULL DEFAULT now(),
 delivered_at timestamptz,
 PRIMARY KEY(zone_id,entity_id,death_count)
);
