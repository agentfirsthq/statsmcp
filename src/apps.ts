import { DAY, HttpError } from './lib';

const ID = /^[a-z0-9][a-z0-9_-]{0,62}$/;

export async function createApp(db: D1Database, id: string) {
  if (!ID.test(id))
    throw new HttpError(
      422,
      'invalid_name',
      'Use lowercase letters, digits, - and _, up to 63 chars',
    );
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const token = `stm_${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  const res = await db
    .prepare('INSERT OR IGNORE INTO apps (id, token, created_at) VALUES (?, ?, ?)')
    .bind(id, token, Date.now())
    .run();
  if (!res.meta.changes) throw new HttpError(409, 'app_exists', `App ${id} already exists`);
  return { app: id, token };
}

export async function listApps(db: D1Database, now = Date.now()) {
  const { results } = await db
    .prepare(
      `SELECT a.id AS app, a.token, a.created_at,
         (SELECT COUNT(*) FROM events e WHERE e.app = a.id AND e.ts >= ?1) AS events_7d,
         (SELECT COUNT(DISTINCT user_id) FROM user_events e WHERE e.app = a.id AND e.ts >= ?1) AS users_7d,
         (SELECT MAX(ts) FROM events e WHERE e.app = a.id) AS last_event_at
       FROM apps a ORDER BY a.id`,
    )
    .bind(now - 7 * DAY)
    .all<{
      app: string;
      token: string;
      created_at: number;
      events_7d: number;
      users_7d: number;
      last_event_at: number | null;
    }>();
  return results.map((r) => ({
    ...r,
    created_at: new Date(r.created_at).toISOString(),
    last_event_at: r.last_event_at === null ? null : new Date(r.last_event_at).toISOString(),
  }));
}

export async function appForToken(db: D1Database, token: string) {
  return db.prepare('SELECT id FROM apps WHERE token = ?').bind(token).first<string>('id');
}

/** The named app, or the only one when there is exactly one. */
export async function resolveApp(db: D1Database, app: string | undefined) {
  const { results } = await db.prepare('SELECT id FROM apps ORDER BY id').all<{ id: string }>();
  const ids = results.map((r) => r.id);
  if (app === undefined) {
    if (ids.length === 1 && ids[0]) return ids[0];
    throw new HttpError(
      422,
      'app_required',
      ids.length ? `Pass app: one of ${ids.join(', ')}` : 'No apps yet; call create_app first',
    );
  }
  if (!ids.includes(app))
    throw new HttpError(404, 'app_not_found', `No app ${app}. Apps: ${ids.join(', ') || 'none'}`);
  return app;
}
