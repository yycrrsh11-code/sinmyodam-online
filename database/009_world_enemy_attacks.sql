ALTER TABLE smd_world_monster_templates
  ADD COLUMN IF NOT EXISTS attack_range double precision NOT NULL DEFAULT 1.5,
  ADD COLUMN IF NOT EXISTS attack_type text NOT NULL DEFAULT 'physical';
