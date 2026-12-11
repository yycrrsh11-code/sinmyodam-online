CREATE TABLE IF NOT EXISTS smd_character_weapon_charge (
  character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
  weapon_group text NOT NULL CHECK (weapon_group IN ('blade','spear')),
  charge double precision NOT NULL DEFAULT 0 CHECK (charge >= 0 AND charge <= 100),
  PRIMARY KEY(character_id,weapon_group)
);
