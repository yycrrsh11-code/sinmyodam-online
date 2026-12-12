ALTER TABLE smd_world_timed_hits ADD COLUMN IF NOT EXISTS critical boolean NOT NULL DEFAULT false;
ALTER TABLE smd_world_timed_hits ADD COLUMN IF NOT EXISTS paralysis_ms integer NOT NULL DEFAULT 0;
ALTER TABLE smd_world_timed_hits ADD COLUMN IF NOT EXISTS is_dot boolean NOT NULL DEFAULT false;
