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
/** CTEs s0..s{n-1}: per user, the time they reached each step. Binds ?1 app, ?2 from, ?3 now, ?4 window, ?5.. steps. */
function funnelSql(
  app: string,
  steps: string[],
  opts: { days: number; windowHours: number },
  now: number,
) {
  if (steps.length < 2 || steps.length > 10)
    throw new HttpError(422, 'invalid_steps', 'A funnel needs 2 to 10 steps');
  const binds: unknown[] = [
    app,
    since(opts.days, now),
    now,
    opts.windowHours * 3_600_000,
    ...steps,
  ];
  const ctes = [
    `s0 AS (SELECT user_id, MIN(ts) AS t, MIN(ts) AS t0 FROM user_events
       WHERE app = ?1 AND event = ?5 AND ts >= ?2 AND ts <= ?3 GROUP BY user_id)`,
  ];
  for (let k = 1; k < steps.length; k++) {
    const after = steps[k] === steps[k - 1] ? '>' : '>=';
    ctes.push(
      `s${k} AS (SELECT e.user_id, MIN(e.ts) AS t, p.t0 FROM user_events e JOIN s${k - 1} p USING (user_id)
         WHERE e.app = ?1 AND e.event = ?${k + 5} AND e.ts ${after} p.t AND e.ts <= p.t0 + ?4
         GROUP BY e.user_id)`,
    );
  }
  return { with: `WITH ${ctes.join(',\n')}`, binds };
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
  const q = funnelSql(app, steps, opts, now);
  const counts = steps.map((_, k) => `(SELECT COUNT(*) FROM s${k}) AS c${k}`).join(', ');
  const row = await db
    .prepare(`${q.with} SELECT ${counts}`)
    .bind(...q.binds)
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
 * The funnel split by a property's value on the event that entered each user into it, largest groups
 * first: `users[k]` is how many in the group reached step k+1.
 */
export async function funnelBreakdown(
  db: D1Database,
  app: string,
  steps: string[],
  opts: { days: number; windowHours: number; property: string; limit: number },
  now = Date.now(),
) {
  const q = funnelSql(app, steps, opts, now);
  const n = q.binds.length;
  const value = COLUMNS.has(opts.property)
    ? `e.${opts.property}`
    : `json_extract(e.props, ?${n + 1})`;
  const binds = [...q.binds, `$."${opts.property.replaceAll('"', '""')}"`, opts.limit];
  const joins = steps
    .slice(1)
    .map((_, i) => `LEFT JOIN s${i + 1} ON s${i + 1}.user_id = s0.user_id`)
    .join(' ');
  const counts = steps.map((_, k) => `COUNT(s${k}.user_id) AS c${k}`).join(', ');
  const { results } = await db
    .prepare(
      `${q.with},
       entry AS MATERIALIZED (SELECT s0.user_id, (SELECT ${value} FROM user_events e
         WHERE e.app = ?1 AND e.user_id = s0.user_id AND e.ts = s0.t0 AND e.event = ?5 LIMIT 1) AS value
         FROM s0)
       SELECT entry.value, ${counts} FROM entry JOIN s0 ON s0.user_id = entry.user_id ${joins}
       GROUP BY entry.value ORDER BY c0 DESC LIMIT ?${n + 2}`,
    )
    .bind(...binds)
    .all<Record<string, unknown>>();
  return results.map((r) => ({
    value: r.value,
    users: steps.map((_, k) => Number(r[`c${k}`] ?? 0)),
  }));
}

/** SDK lifecycle and identity events, which say nothing about where a person gave up. */
const PASSIVE = [
  'Application Opened',
  'Application Backgrounded',
  'Application Became Active',
  'Application Installed',
  'Application Updated',
  '$identify',
  '$create_alias',
  '$pageleave',
];
/** An event's label: screens and pages by name, so "last seen" points at a place in the app. */
const ACTION = `CASE
  WHEN event = '$screen' THEN 'Screen: ' || COALESCE(json_extract(props, '$."$screen_name"'), '?')
  WHEN event = '$pageview' THEN 'Page: ' || COALESCE(json_extract(props, '$."$pathname"'), '?')
  ELSE event END`;

/**
 * For each step after the first: the users who reached the step before it but not this one, the last
 * thing each of them did inside the funnel window (lifecycle events left out) and a sample of their ids.
 */
export async function funnelDropoff(
  db: D1Database,
  app: string,
  steps: string[],
  opts: { days: number; windowHours: number },
  now = Date.now(),
) {
  const q = funnelSql(app, steps, opts, now);
  const passive = PASSIVE.map((e) => `'${e.replaceAll("'", "''")}'`).join(', ');
  const stmts = steps.slice(1).map((_, i) =>
    db
      .prepare(
        `${q.with},
         dropped AS (SELECT p.user_id, p.t, p.t0 FROM s${i} p LEFT JOIN s${i + 1} n USING (user_id)
           WHERE n.user_id IS NULL),
         last AS (SELECT d.user_id, (SELECT ${ACTION} FROM user_events e
           WHERE e.app = ?1 AND e.user_id = d.user_id AND e.ts >= d.t AND e.ts <= d.t0 + ?4
             AND e.event NOT IN (${passive})
           ORDER BY e.ts DESC LIMIT 1) AS action FROM dropped d)
         SELECT action, COUNT(*) AS users, json_group_array(user_id) AS ids FROM last
         GROUP BY action ORDER BY users DESC`,
      )
      .bind(...q.binds),
  );
  const results = await db.batch<{ action: string | null; users: number; ids: string }>(stmts);
  return results.map((r, i) => {
    const rows = r.results;
    const ids = rows.flatMap((x) => JSON.parse(x.ids) as string[]);
    return {
      after_step: i + 1,
      users: rows.reduce((n, x) => n + x.users, 0),
      last_action: rows.slice(0, 12).map((x) => ({ action: x.action, users: x.users })),
      sample_users: ids.slice(0, 50),
    };
  });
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
  // MATERIALIZED: inlined, SQLite rescans the user_events view for every joined row (11 s on 17k events).
  const firsts = `firsts AS MATERIALIZED (SELECT user_id, ${bucket(opts.interval, 'MIN(ts)')} AS cohort
      FROM user_events WHERE app = ?1 ${start} GROUP BY user_id HAVING MIN(ts) >= ?2)`;
  const [sizes, kept] = await db.batch<{ cohort: string; n?: number; users: number }>([
    db
      .prepare(`WITH ${firsts} SELECT cohort, COUNT(*) AS users FROM firsts GROUP BY cohort`)
      .bind(...binds),
    db
      .prepare(
        `WITH ${firsts},
           activity AS MATERIALIZED (SELECT DISTINCT user_id, ${b} AS period FROM user_events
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

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Headline numbers for the last `days` against the `days` before, and active users per UTC day for
 * both periods, aligned by day offset so they can be drawn on one axis.
 */
export async function overview(db: D1Database, app: string, days: number, now = Date.now()) {
  const cur = since(days, now);
  const prev = since(2 * days, now);
  const [totals, fresh, daily] = await db.batch<Record<string, number | string>>([
    db
      .prepare(
        `SELECT
           COUNT(DISTINCT CASE WHEN ts >= ?2 THEN user_id END) AS users,
           COUNT(DISTINCT CASE WHEN ts < ?2 THEN user_id END) AS users_prev,
           SUM(ts >= ?2) AS events, SUM(ts < ?2) AS events_prev,
           COUNT(DISTINCT CASE WHEN ts >= ?2 THEN session_id END) AS sessions,
           COUNT(DISTINCT CASE WHEN ts < ?2 THEN session_id END) AS sessions_prev
         FROM user_events WHERE app = ?1 AND ts >= ?3 AND ts <= ?4`,
      )
      .bind(app, cur, prev, now),
    db
      .prepare(
        `SELECT SUM(f >= ?2) AS new_users, SUM(f >= ?3 AND f < ?2) AS new_users_prev
         FROM (SELECT MIN(ts) AS f FROM user_events WHERE app = ?1 GROUP BY user_id)`,
      )
      .bind(app, cur, prev),
    db
      .prepare(
        `SELECT date(ts / 1000, 'unixepoch') AS day, COUNT(DISTINCT user_id) AS users
         FROM user_events WHERE app = ?1 AND ts >= ?2 AND ts <= ?3 GROUP BY day`,
      )
      .bind(app, since(2 * days + 1, now), now),
  ]);
  const t = (totals?.results[0] ?? {}) as Record<string, number | null>;
  const f = (fresh?.results[0] ?? {}) as Record<string, number | null>;
  const n = (k: string, src = t) => src[k] ?? 0;
  const byDay = new Map(daily?.results.map((r) => [r.day as string, r.users as number]));
  const series = Array.from({ length: days }, (_, i) => {
    const day = utcDay(now - (days - 1 - i) * DAY);
    const before = utcDay(now - (2 * days - 1 - i) * DAY);
    return { day, users: byDay.get(day) ?? 0, previous: byDay.get(before) ?? 0 };
  });
  return {
    days,
    users: { value: n('users'), previous: n('users_prev') },
    new_users: { value: n('new_users', f), previous: n('new_users_prev', f) },
    returning_users: {
      value: n('users') - n('new_users', f),
      previous: n('users_prev') - n('new_users_prev', f),
    },
    sessions: { value: n('sessions'), previous: n('sessions_prev') },
    events: { value: n('events'), previous: n('events_prev') },
    series,
  };
}

/** Users seen in the last `days`, most recent first, with where they are now (latest version, OS, country). */
export async function users(
  db: D1Database,
  app: string,
  opts: { days: number; limit: number; userId?: string | undefined },
  now = Date.now(),
) {
  const only = opts.userId ? 'AND user_id = ?4' : '';
  const { results } = await db
    .prepare(
      `WITH latest AS (
         SELECT user_id, app_version, os, os_version, device, country,
           ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY ts DESC) AS rn
         FROM user_events WHERE app = ?1 AND ts >= ?2 ${only}),
       stats AS (
         SELECT user_id, MIN(ts) AS first_seen, MAX(ts) AS last_seen, COUNT(*) AS events,
           COUNT(DISTINCT session_id) AS sessions,
           COUNT(DISTINCT date(ts / 1000, 'unixepoch')) AS active_days,
           COUNT(DISTINCT distinct_id) AS ids,
           MAX(event = '$identify' OR distinct_id != user_id) AS identified
         FROM user_events WHERE app = ?1 ${only} GROUP BY user_id HAVING MAX(ts) >= ?2)
       SELECT s.*, l.app_version, l.os, l.os_version, l.device, l.country
       FROM stats s JOIN latest l ON l.user_id = s.user_id AND l.rn = 1
       ORDER BY s.last_seen DESC LIMIT ?3`,
    )
    .bind(app, since(opts.days, now), opts.limit, ...(opts.userId ? [opts.userId] : []))
    .all<Record<string, unknown> & { first_seen: number; last_seen: number; identified: number }>();
  return results.map((r) => ({
    ...r,
    identified: Boolean(r.identified),
    first_seen: new Date(r.first_seen).toISOString(),
    last_seen: new Date(r.last_seen).toISOString(),
  }));
}

/** Property keys seen on recent events, most common first, for picking a breakdown. */
export async function propertyKeys(db: D1Database, app: string, event?: string) {
  const { results } = await db
    .prepare(
      `SELECT j.key AS key, COUNT(*) AS events FROM
         (SELECT props FROM events WHERE app = ?1 ${event ? 'AND event = ?2' : ''}
          AND props IS NOT NULL ORDER BY ts DESC LIMIT 5000) e, json_each(e.props) j
       WHERE j.key NOT LIKE '$%' OR j.key IN ('$screen_name', '$pathname')
       GROUP BY j.key ORDER BY events DESC LIMIT 50`,
    )
    .bind(app, ...(event ? [event] : []))
    .all<{ key: string; events: number }>();
  return results;
}
