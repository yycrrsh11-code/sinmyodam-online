ALTER TABLE smd_companion_kill_rewards ADD COLUMN IF NOT EXISTS drop_x double precision;
ALTER TABLE smd_companion_kill_rewards ADD COLUMN IF NOT EXISTS drop_y double precision;
ALTER TABLE smd_world_drops ADD COLUMN IF NOT EXISTS companion_reward_kind text CHECK(companion_reward_kind IN ('gold','item','gear'));
ALTER TABLE smd_world_drops ADD COLUMN IF NOT EXISTS companion_reward_index integer;
ALTER TABLE smd_world_drops ADD COLUMN IF NOT EXISTS companion_reward_entity text;
ALTER TABLE smd_world_drops ADD COLUMN IF NOT EXISTS companion_reward_death integer;
CREATE UNIQUE INDEX IF NOT EXISTS smd_companion_reward_drop_once ON smd_world_drops(zone_id,companion_reward_entity,companion_reward_death,companion_reward_index) WHERE companion_reward_entity IS NOT NULL;
