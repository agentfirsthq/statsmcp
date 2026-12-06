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
