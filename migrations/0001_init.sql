-- An app is one project token. SDKs send it as api_key / token; it can only write events.
CREATE TABLE apps (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- One row per event. Properties every analysis needs are columns; the rest stay in props (JSON).
-- ts is milliseconds since epoch, UTC, corrected for the device clock with the SDK's sent_at.
CREATE TABLE events (
  uuid TEXT NOT NULL UNIQUE,
  app TEXT NOT NULL,
  event TEXT NOT NULL,
  distinct_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  session_id TEXT,
  app_version TEXT,
  os TEXT,
  os_version TEXT,
  device TEXT,
  country TEXT,
  lib TEXT,
  props TEXT
);

CREATE INDEX events_app_ts ON events (app, ts);
CREATE INDEX events_app_event_ts ON events (app, event, ts);

-- Links an anonymous or alias distinct_id to the person it belongs to, from $identify and
-- $create_alias events. An id is linked once; later events never move it to another person.
CREATE TABLE identities (
  app TEXT NOT NULL,
  distinct_id TEXT NOT NULL,
  person TEXT NOT NULL,
  PRIMARY KEY (app, distinct_id)
) WITHOUT ROWID;

-- Events with user_id: the person for linked ids, otherwise the distinct_id itself.
-- Every per-user count reads this view, so linking an id also merges its earlier events.
CREATE VIEW user_events AS
SELECT e.*, COALESCE(i.person, e.distinct_id) AS user_id
FROM events e
LEFT JOIN identities i ON i.app = e.app AND i.distinct_id = e.distinct_id;

-- Funnels saved from the dashboard, so the questions you keep asking stay one click away.
CREATE TABLE saved_funnels (
  id TEXT PRIMARY KEY,
  app TEXT NOT NULL,
  name TEXT NOT NULL,
  steps TEXT NOT NULL,          -- JSON array of event names
  window_hours INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX saved_funnels_app ON saved_funnels (app, created_at);
