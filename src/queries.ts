// Analysis over events. Users are counted by user_id from the user_events view, so an identified
// person's anonymous ids count once. All periods are UTC; weeks start on Monday.
import { DAY, HttpError } from './lib';

export type Interval = 'day' | 'week' | 'month';

/** SQL for the start of the period holding `col` (ms since epoch), as YYYY-MM-DD. */
const bucket = (interval: Interval, col: string) =>
  interval === 'day'
    ? `date(${col} / 1000, 'unixepoch')`
    : interval === 'week'
      ? `date(${col} / 1000, 'unixepoch', '-6 days', 'weekday 1')`
      : `date(${col} / 1000, 'unixepoch', 'start of month')`;

const COLUMNS = new Set(['event', 'app_version', 'os', 'os_version', 'device', 'country', 'lib']);

/** A column, or a key in props read with a bound JSON path. */
function propertyExpr(property: string): { sql: string; bind: string[] } {
  if (COLUMNS.has(property)) return { sql: property, bind: [] };
  return { sql: 'json_extract(props, ?)', bind: [`$."${property.replaceAll('"', '""')}"`] };
}

const since = (days: number, now: number) => now - days * DAY;

export async function activeUsers(
  db: D1Database,
  app: string,
  interval: Interval,
  days: number,
  now = Date.now(),
) {
  const from = since(days, now);
  const b = bucket(interval, 'ts');
  const [active, fresh] = await db.batch<{ period: string; users: number; events?: number }>([
    db
      .prepare(
        `SELECT ${b} AS period, COUNT(DISTINCT user_id) AS users, COUNT(*) AS events
         FROM user_events WHERE app = ? AND ts >= ? GROUP BY period ORDER BY period`,
      )
      .bind(app, from),
    db
      .prepare(
        `SELECT ${bucket(interval, 'f')} AS period, COUNT(*) AS users
         FROM (SELECT MIN(ts) AS f FROM user_events WHERE app = ? GROUP BY user_id)
         WHERE f >= ? GROUP BY period`,
      )
      .bind(app, from),
  ]);
  const newByPeriod = new Map(fresh?.results.map((r) => [r.period, r.users]));
  return (active?.results ?? []).map((r) => ({
    period: r.period,
    users: r.users,
    new_users: newByPeriod.get(r.period) ?? 0,
    events: r.events ?? 0,
  }));
}

/** Events in the last `days`, with the same-length period before it for comparison. */
export async function topEvents(db: D1Database, app: string, days: number, now = Date.now()) {
  const cur = since(days, now);
  const { results } = await db
    .prepare(
      `SELECT event,
         SUM(ts >= ?2) AS count,
         COUNT(DISTINCT CASE WHEN ts >= ?2 THEN user_id END) AS users,
         SUM(ts < ?2) AS previous_count
       FROM user_events WHERE app = ?1 AND ts >= ?3
       GROUP BY event ORDER BY count DESC LIMIT 100`,
    )
    .bind(app, cur, since(2 * days, now))
    .all<{ event: string; count: number; users: number; previous_count: number }>();
  return results
    .filter((r) => r.count > 0 || r.previous_count > 0)
    .map((r) => ({
      ...r,
      change_pct: r.previous_count
        ? Math.round(((r.count - r.previous_count) / r.previous_count) * 100)
        : null,
    }));
}

export async function breakdown(
  db: D1Database,
  app: string,
  property: string,
  opts: { event?: string | undefined; days: number; limit: number },
  now = Date.now(),
) {
  const p = propertyExpr(property);
  const where = opts.event ? 'AND event = ?' : '';
  const { results } = await db
    .prepare(
      `SELECT ${p.sql} AS value, COUNT(*) AS count, COUNT(DISTINCT user_id) AS users
       FROM user_events WHERE app = ? AND ts >= ? ${where}
       GROUP BY value ORDER BY count DESC LIMIT ?`,
    )
    .bind(...p.bind, app, since(opts.days, now), ...(opts.event ? [opts.event] : []), opts.limit)
    .all<{ value: unknown; count: number; users: number }>();
  return results;
}

/**
 * Ordered funnel by user (see user_events). Each user enters at their first step-1 event in the range; step k
 * counts when its event happens after step k-1 and within `windowHours` of entering.
 */
export async function funnel(
  db: D1Database,
  app: string,
  steps: string[],
  opts: { days: number; windowHours: number },
  now = Date.now(),
) {
  if (steps.length < 2 || steps.length > 10)
    throw new HttpError(422, 'invalid_steps', 'A funnel needs 2 to 10 steps');
  const window = opts.windowHours * 3_600_000;
  const binds: unknown[] = [app, since(opts.days, now), now, window];
  const ctes = [
    `s0 AS (SELECT user_id, MIN(ts) AS t, MIN(ts) AS t0 FROM user_events
       WHERE app = ?1 AND event = ?5 AND ts >= ?2 AND ts <= ?3 GROUP BY user_id)`,
  ];
  binds.push(steps[0]);
  for (let k = 1; k < steps.length; k++) {
    binds.push(steps[k]);
    const after = steps[k] === steps[k - 1] ? '>' : '>=';
    ctes.push(
      `s${k} AS (SELECT e.user_id, MIN(e.ts) AS t, p.t0 FROM user_events e JOIN s${k - 1} p USING (user_id)
         WHERE e.app = ?1 AND e.event = ?${k + 5} AND e.ts ${after} p.t AND e.ts <= p.t0 + ?4
         GROUP BY e.user_id)`,
    );
  }
  const counts = steps.map((_, k) => `(SELECT COUNT(*) FROM s${k}) AS c${k}`).join(', ');
  const row = await db
    .prepare(`WITH ${ctes.join(',\n')} SELECT ${counts}`)
    .bind(...binds)
    .first<Record<string, number>>();
  const users = steps.map((_, k) => row?.[`c${k}`] ?? 0);
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
  return steps.map((event, k) => ({
    step: k + 1,
    event,
    users: users[k] ?? 0,
    pct_of_first: pct(users[k] ?? 0, users[0] ?? 0),
    pct_of_previous: k ? pct(users[k] ?? 0, users[k - 1] ?? 0) : 100,
  }));
}

/**
 * Cohort retention. A cohort is the users whose first start event falls in a period; offset n is the
 * share of them with a return event n periods later. Without events, any event counts.
 */
export async function retention(
  db: D1Database,
  app: string,
  opts: {
    interval: 'day' | 'week';
    periods: number;
    startEvent?: string | undefined;
    returnEvent?: string | undefined;
  },
  now = Date.now(),
) {
  const len = opts.interval === 'day' ? 1 : 7;
  const from = since(opts.periods * len, now);
  const b = bucket(opts.interval, 'ts');
  const start = opts.startEvent ? 'AND event = ?3' : '';
  const ret = opts.returnEvent ? `AND event = ?${opts.startEvent ? 4 : 3}` : '';
  const binds = [app, from, opts.startEvent, opts.returnEvent].filter((v) => v !== undefined);
  const firsts = `firsts AS (SELECT user_id, ${bucket(opts.interval, 'MIN(ts)')} AS cohort
      FROM user_events WHERE app = ?1 ${start} GROUP BY user_id HAVING MIN(ts) >= ?2)`;
  const [sizes, kept] = await db.batch<{ cohort: string; n?: number; users: number }>([
    db
      .prepare(`WITH ${firsts} SELECT cohort, COUNT(*) AS users FROM firsts GROUP BY cohort`)
      .bind(...binds),
    db
      .prepare(
        `WITH ${firsts},
           activity AS (SELECT DISTINCT user_id, ${b} AS period FROM user_events
             WHERE app = ?1 AND ts >= ?2 ${ret})
         SELECT f.cohort, CAST(ROUND(julianday(a.period) - julianday(f.cohort)) AS INTEGER) / ${len} AS n,
           COUNT(*) AS users
         FROM firsts f JOIN activity a USING (user_id)
         WHERE a.period >= f.cohort GROUP BY f.cohort, n`,
      )
      .bind(...binds),
  ]);
  const cohorts = (sizes?.results ?? []).sort((a, b) => a.cohort.localeCompare(b.cohort));
  return cohorts.map((c) => {
    const retained: { n: number; users: number; pct: number }[] = [];
    for (const r of kept?.results ?? [])
      if (r.cohort === c.cohort && r.n !== undefined)
        retained.push({ n: r.n, users: r.users, pct: Math.round((r.users / c.users) * 1000) / 10 });
    return { cohort: c.cohort, users: c.users, retained: retained.sort((a, b) => a.n - b.n) };
  });
}

export async function recentEvents(
  db: D1Database,
  app: string,
  opts: { event?: string | undefined; distinctId?: string | undefined; limit: number },
) {
  const where = [
    'app = ?1',
    ...(opts.event ? ['event = ?2'] : []),
    ...(opts.distinctId ? ['(distinct_id = ?3 OR user_id = ?3)'] : []),
  ];
  const binds = [app, opts.event ?? null, opts.distinctId ?? null];
  const { results } = await db
    .prepare(
      `SELECT uuid, event, distinct_id, user_id, ts, session_id, app_version, os, os_version, device,
         country, lib, props FROM user_events WHERE ${where.join(' AND ')} ORDER BY ts DESC LIMIT ?4`,
    )
    .bind(...binds, opts.limit)
    .all<Record<string, unknown> & { ts: number; props: string | null }>();
  return results.map((r) => ({
    ...r,
    ts: new Date(r.ts).toISOString(),
    props: r.props ? JSON.parse(r.props) : null,
  }));
}

const MAX_ROWS = 500;

/**
 * Read-only SQL. The query is wrapped as a subquery, which SQLite only accepts for SELECT/WITH, so
 * nothing it contains can write; a `;` is refused so no second statement can follow.
 */
export async function runQuery(db: D1Database, sql: string) {
  const inner = sql.trim().replace(/;+\s*$/, '');
  if (!inner) throw new HttpError(422, 'empty_query', 'Pass a SELECT');
  if (inner.includes(';'))
    throw new HttpError(422, 'one_statement', 'Pass one SELECT without ";" inside');
  try {
    const { results } = await db
      .prepare(`SELECT * FROM (\n${inner}\n) LIMIT ${MAX_ROWS + 1}`)
      .all();
    return {
      rows: results.slice(0, MAX_ROWS),
      truncated: results.length > MAX_ROWS,
    };
  } catch (e) {
    throw new HttpError(400, 'sql_error', e instanceof Error ? e.message : String(e));
  }
}
