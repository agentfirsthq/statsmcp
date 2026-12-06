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
