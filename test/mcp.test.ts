import { beforeAll, describe, expect, it } from 'vitest';
import { daysAgo, iosEvent, newApp, sendBatch, tool } from './helpers';

// Fixture for app "reader":
//   u1: installed 20 days ago, onboarding -> source added -> reader opened, back 13 days ago
//   u2: installed 20 days ago, onboarding -> source add failed, never back
//   u3: installed 2 days ago, onboarding -> source added
beforeAll(async () => {
  const { token } = await newApp('reader');
  const ev = (name: string, user: string, d: number, hour: number, extra = {}) =>
    iosEvent(name, user, daysAgo(d, hour), extra);
  await sendBatch(token, [
    ev('onboarding_completed', 'u1', 20, 9),
    ev('source_added', 'u1', 20, 10, { kind: 'komga' }),
    ev('reader_opened', 'u1', 20, 11, { mode: 'paged' }),
    ev('reader_opened', 'u1', 13, 11, { mode: 'webtoon' }),
    ev('onboarding_completed', 'u2', 20, 9),
    ev('source_add_failed', 'u2', 20, 10, { kind: 'kavita', reason: 'tls' }),
    ev('onboarding_completed', 'u3', 2, 9),
    ev('source_added', 'u3', 2, 10, { kind: 'komga' }),
  ]);
  await newApp('other');
});

describe('auth', () => {
  it('needs the bearer key', async () => {
    expect((await tool('list_apps', {}, 'wrong')).status).toBe(401);
  });
});

describe('tools', () => {
  it('list_apps shows tokens and recent activity', async () => {
    const { body } = await tool('list_apps');
    const reader = body.apps.find((a: { app: string }) => a.app === 'reader');
    expect(reader).toMatchObject({ users_7d: 1, events_7d: 2 });
    expect(reader.token).toMatch(/^stm_[0-9a-f]{32}$/);
    expect(body.host).toBe('https://stats.example.com');
  });

  it('create_app refuses duplicates and bad names', async () => {
    expect((await tool('create_app', { app: 'reader' })).body.error).toBe('app_exists');
    expect((await tool('create_app', { app: 'Bad Name' })).body.error).toBe('invalid_name');
  });

  it('asks which app when there are several', async () => {
    const res = await tool('top_events', {});
    expect(res.isError).toBe(true);
    expect(res.body.error).toBe('app_required');
  });

  it('active_users counts active and new users per day', async () => {
    const { body } = await tool('active_users', { app: 'reader', days: 30 });
    const day20 = daysAgo(20).toISOString().slice(0, 10);
    expect(body.rows.find((r: { period: string }) => r.period === day20)).toMatchObject({
      users: 2,
      new_users: 2,
      events: 5,
    });
  });

  it('top_events compares with the previous period', async () => {
    const { body } = await tool('top_events', { app: 'reader', days: 7 });
    expect(body.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ event: 'source_added', count: 1, users: 1, previous_count: 0 }),
      ]),
    );
  });

  it('breakdown splits by a column and by an event property', async () => {
    const byKind = await tool('breakdown', { app: 'reader', property: 'kind' });
    expect(byKind.body.rows).toEqual(
      expect.arrayContaining([
        { value: 'komga', count: 2, users: 2 },
        { value: null, count: 5, users: 3 },
      ]),
    );
    const byMode = await tool('breakdown', {
      app: 'reader',
      property: 'mode',
      event: 'reader_opened',
    });
    expect(byMode.body.rows).toHaveLength(2);
    const byVersion = await tool('breakdown', { app: 'reader', property: 'app_version' });
    expect(byVersion.body.rows[0]).toMatchObject({ value: '1.2.0', count: 8 });
  });

  it('funnel follows the order of steps', async () => {
    const { body } = await tool('funnel', {
      app: 'reader',
      steps: ['onboarding_completed', 'source_added', 'reader_opened'],
    });
    expect(body.steps.map((s: { users: number }) => s.users)).toEqual([3, 2, 1]);
    expect(body.steps[1]).toMatchObject({ pct_of_first: 66.7, pct_of_previous: 66.7 });
    expect(body.steps[2]).toMatchObject({ pct_of_first: 33.3, pct_of_previous: 50 });
  });

  it('funnel respects the window', async () => {
    const { body } = await tool('funnel', {
      app: 'reader',
      steps: ['onboarding_completed', 'source_added'],
      window_hours: 1,
    });
    expect(body.steps[1].users).toBe(2);
    const narrow = await tool('funnel', {
      app: 'reader',
      steps: ['onboarding_completed', 'reader_opened'],
      window_hours: 1,
    });
    expect(narrow.body.steps[1].users).toBe(0);
  });

  it('retention by day: day 0 and day 7 of the first cohort', async () => {
    const { body } = await tool('retention', { app: 'reader', interval: 'day', periods: 30 });
    const cohort = body.rows.find(
      (r: { cohort: string }) => r.cohort === daysAgo(20).toISOString().slice(0, 10),
    );
    expect(cohort.users).toBe(2);
    expect(cohort.retained).toEqual([
      { n: 0, users: 2, pct: 100 },
      { n: 7, users: 1, pct: 50 },
    ]);
  });

  it('recent_events returns raw events', async () => {
    const { body } = await tool('recent_events', { app: 'reader', event: 'source_add_failed' });
    expect(body.rows[0]).toMatchObject({
      distinct_id: 'u2',
      props: { kind: 'kavita', reason: 'tls' },
    });
  });

  it('empty results carry a note', async () => {
    const { body } = await tool('active_users', { app: 'other' });
    expect(body.rows).toEqual([]);
    expect(body.note).toMatch(/No events/);
  });

  it('run_query reads and cannot write', async () => {
    const ok = await tool('run_query', {
      sql: "SELECT event, COUNT(*) AS n FROM events WHERE app = 'reader' GROUP BY event ORDER BY n DESC;",
    });
    expect(ok.body.rows[0]).toEqual({ event: 'onboarding_completed', n: 3 });

    for (const sql of [
      'DELETE FROM events',
      'SELECT 1; DELETE FROM events',
      'WITH x AS (SELECT 1) DELETE FROM events',
      'SELECT 1) ; DROP TABLE events; --',
      'SELECT 1 --',
    ]) {
      const res = await tool('run_query', { sql });
      if (sql === 'SELECT 1 --') expect(res.isError).toBe(false);
      else expect(res.isError).toBe(true);
    }
    const still = await tool('run_query', {
      sql: "SELECT COUNT(*) AS n FROM events WHERE app = 'reader'",
    });
    expect(still.body.rows[0].n).toBe(8);
  });
});
