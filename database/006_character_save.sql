CREATE TABLE IF NOT EXISTS smd_character_saves (
  character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
  save_version integer NOT NULL DEFAULT 1 CHECK(save_version > 0),
  save_data jsonb NOT NULL CHECK(jsonb_typeof(save_data) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
