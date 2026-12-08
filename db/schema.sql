CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS floormaps (
  id BIGSERIAL PRIMARY KEY,
  owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Untitled Floor Plan',
  is_template BOOLEAN NOT NULL DEFAULT FALSE,
  canvas_data JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS floormaps_owner_user_id_idx ON floormaps(owner_user_id);
CREATE INDEX IF NOT EXISTS floormaps_owner_template_idx ON floormaps(owner_user_id, is_template);

CREATE TABLE IF NOT EXISTS events (
  id BIGSERIAL PRIMARY KEY,
  owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  floorplan_id BIGINT REFERENCES floormaps(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  location TEXT,
  budget NUMERIC(12, 2) CHECK (budget IS NULL OR budget >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  expected_attendees INTEGER CHECK (expected_attendees IS NULL OR expected_attendees >= 0),
  status TEXT NOT NULL DEFAULT 'planning'
    CONSTRAINT events_status_check CHECK (status IN ('planning', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

-- Keep existing databases aligned with the current set of event statuses.
UPDATE events SET status = 'planning' WHERE status = 'confirmed';
ALTER TABLE events ALTER COLUMN status SET DEFAULT 'planning';
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'events'::regclass AND conname = 'events_status_check'
      AND pg_get_constraintdef(oid) ILIKE '%confirmed%'
  ) THEN
    ALTER TABLE events DROP CONSTRAINT events_status_check;
    ALTER TABLE events
      ADD CONSTRAINT events_status_check CHECK (status IN ('planning', 'completed', 'cancelled'));
  END IF;
END
$$;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS floorplan_id BIGINT REFERENCES floormaps(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS events_owner_user_id_idx ON events(owner_user_id);
CREATE INDEX IF NOT EXISTS events_starts_at_idx ON events(starts_at);
CREATE INDEX IF NOT EXISTS events_floorplan_id_idx ON events(floorplan_id);

CREATE TABLE IF NOT EXISTS event_members (
  event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'editor'
    CHECK (role IN ('editor', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, user_id)
);

ALTER TABLE event_members
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'editor';

CREATE INDEX IF NOT EXISTS event_members_user_id_idx ON event_members(user_id);

CREATE TABLE IF NOT EXISTS event_invitations (
  id BIGSERIAL PRIMARY KEY,
  event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  name TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined')),
  token TEXT NOT NULL UNIQUE,
  invited_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, email)
);

CREATE INDEX IF NOT EXISTS event_invitations_event_id_idx ON event_invitations(event_id);

CREATE TABLE IF NOT EXISTS tasks (
  id BIGSERIAL PRIMARY KEY,
  event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  due_date DATE,
  completed_at TIMESTAMPTZ,
  assigned_to_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS assigned_to_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;

UPDATE tasks
SET assigned_to_user_id = events.owner_user_id
FROM events
WHERE tasks.event_id = events.id AND tasks.assigned_to_user_id IS NULL;

CREATE INDEX IF NOT EXISTS tasks_event_id_idx ON tasks(event_id);
CREATE INDEX IF NOT EXISTS tasks_due_date_idx ON tasks(due_date);
CREATE INDEX IF NOT EXISTS tasks_assigned_to_user_id_idx ON tasks(assigned_to_user_id);

CREATE TABLE IF NOT EXISTS custom_objects (
  id BIGSERIAL PRIMARY KEY,
  owner_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Object',
  shape_type TEXT NOT NULL CHECK (shape_type IN ('polygon', 'circle', 'group')),
  width NUMERIC(8, 2) NOT NULL,
  height NUMERIC(8, 2) NOT NULL,
  sides INTEGER,
  ratio_locked BOOLEAN NOT NULL DEFAULT TRUE,
  rotation NUMERIC(6, 2) NOT NULL DEFAULT 0,
  group_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE custom_objects
  DROP COLUMN IF EXISTS cost;

ALTER TABLE custom_objects
  DROP CONSTRAINT IF EXISTS custom_objects_shape_type_check;

ALTER TABLE custom_objects
  ADD CONSTRAINT custom_objects_shape_type_check CHECK (shape_type IN ('polygon', 'circle', 'group'));

ALTER TABLE custom_objects
  ADD COLUMN IF NOT EXISTS group_data JSONB;

ALTER TABLE custom_objects
  ADD COLUMN IF NOT EXISTS rotation NUMERIC(6, 2) NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS custom_objects_owner_user_id_idx ON custom_objects(owner_user_id);

CREATE TABLE IF NOT EXISTS floormap_objects (
  floormap_id BIGINT NOT NULL REFERENCES floormaps(id) ON DELETE CASCADE,
  object_id BIGINT NOT NULL REFERENCES custom_objects(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (floormap_id, object_id)
);

CREATE INDEX IF NOT EXISTS floormap_objects_object_id_idx ON floormap_objects(object_id);

CREATE TABLE IF NOT EXISTS budget_scenarios (
  id BIGSERIAL PRIMARY KEY,
  event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS budget_scenarios_event_id_idx ON budget_scenarios(event_id);

CREATE TABLE IF NOT EXISTS budget_items (
  id BIGSERIAL PRIMARY KEY,
  scenario_id BIGINT NOT NULL REFERENCES budget_scenarios(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('expense', 'revenue')),
  category TEXT NOT NULL,
  description TEXT,
  projected_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (projected_amount >= 0),
  actual_amount NUMERIC(12, 2) CHECK (actual_amount IS NULL OR actual_amount >= 0),
  item_date DATE,
  created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS budget_items_scenario_id_idx ON budget_items(scenario_id);

-- Per-person items scale with attendance; each scenario keeps its own attendance range.
ALTER TABLE budget_items
  ADD COLUMN IF NOT EXISTS per_person BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE budget_scenarios
  ADD COLUMN IF NOT EXISTS worst_attendance INTEGER CHECK (worst_attendance IS NULL OR worst_attendance >= 0);
ALTER TABLE budget_scenarios
  ADD COLUMN IF NOT EXISTS expected_attendance INTEGER CHECK (expected_attendance IS NULL OR expected_attendance >= 0);
ALTER TABLE budget_scenarios
  ADD COLUMN IF NOT EXISTS best_attendance INTEGER CHECK (best_attendance IS NULL OR best_attendance >= 0);

CREATE TABLE IF NOT EXISTS event_notes (
  id BIGSERIAL PRIMARY KEY,
  event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'general'
    CHECK (category IN ('decision', 'staff', 'food', 'venue', 'vendor', 'general')),
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  updated_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS event_notes_event_id_idx ON event_notes(event_id);

CREATE TABLE IF NOT EXISTS schedule_items (
  id BIGSERIAL PRIMARY KEY,
  event_id BIGINT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  location TEXT,
  audience TEXT NOT NULL DEFAULT 'everyone'
    CHECK (audience IN ('everyone', 'attendees', 'staff')),
  details TEXT,
  created_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX IF NOT EXISTS schedule_items_event_id_idx ON schedule_items(event_id, starts_at);
