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
