ALTER TABLE smd_world_parties ADD COLUMN IF NOT EXISTS loot_cursor smallint NOT NULL DEFAULT 0 CHECK (loot_cursor IN (0,1));
