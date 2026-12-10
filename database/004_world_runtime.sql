CREATE TABLE IF NOT EXISTS smd_character_presence (
  character_id uuid PRIMARY KEY REFERENCES smd_characters(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES smd_accounts(id) ON DELETE CASCADE,
  zone_id text NOT NULL DEFAULT 'field',
  x double precision NOT NULL DEFAULT 0,
  y double precision NOT NULL DEFAULT 0,
  direction smallint NOT NULL DEFAULT 0,
  online boolean NOT NULL DEFAULT false,
  connected_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS smd_character_presence_zone_idx ON smd_character_presence(zone_id,online);

CREATE TABLE IF NOT EXISTS smd_world_drops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id text NOT NULL,
  item_key text NOT NULL,
  quantity integer NOT NULL CHECK(quantity>0),
  x double precision NOT NULL,
  y double precision NOT NULL,
  owner_character_id uuid REFERENCES smd_characters(id) ON DELETE SET NULL,
  owner_party_id uuid,
  priority_until timestamptz,
  picked_by uuid REFERENCES smd_characters(id) ON DELETE SET NULL,
  picked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS smd_world_drops_active_idx ON smd_world_drops(zone_id,picked_at,created_at);

CREATE TABLE IF NOT EXISTS smd_character_inventory (
  character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
  item_key text NOT NULL,
  quantity integer NOT NULL DEFAULT 0 CHECK(quantity>=0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(character_id,item_key)
);

CREATE TABLE IF NOT EXISTS smd_world_parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  leader_character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS smd_world_party_members (
  party_id uuid NOT NULL REFERENCES smd_world_parties(id) ON DELETE CASCADE,
  character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(party_id,character_id),
  UNIQUE(character_id)
);
CREATE TABLE IF NOT EXISTS smd_world_party_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_id uuid NOT NULL REFERENCES smd_world_parties(id) ON DELETE CASCADE,
  from_character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
  to_character_id uuid NOT NULL REFERENCES smd_characters(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
  accepted_at timestamptz
);
