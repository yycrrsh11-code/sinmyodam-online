CREATE TABLE IF NOT EXISTS smd_companion_grant_revisions (
 character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
 revision bigint NOT NULL DEFAULT 0 CHECK(revision>=0)
);
CREATE TABLE IF NOT EXISTS smd_companion_pickup_receipts (
 drop_id uuid PRIMARY KEY REFERENCES smd_world_drops(id) ON DELETE CASCADE,
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
