CREATE TABLE IF NOT EXISTS smd_companion_grant_events (
 character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
 revision bigint NOT NULL CHECK(revision>0),
 grant_data jsonb NOT NULL,
 PRIMARY KEY(character_id,revision)
);
