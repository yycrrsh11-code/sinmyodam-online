CREATE TABLE IF NOT EXISTS smd_companion_tame_channels (
 character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
 zone_id text, entity_id text, attempt_id text, channel jsonb,
 cooldown_until bigint NOT NULL DEFAULT 0,
 UNIQUE(zone_id,entity_id)
);
