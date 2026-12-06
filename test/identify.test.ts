import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { daysAgo, iosEvent, newApp, sendBatch, tool } from './helpers';

// One person on two devices: anonymous a1 and a2 both log in as user-1, and only user-1 buys.
// legacy-2 is aliased to user-2. b1 never logs in.
const identify = (user: string, anon: string, d: number) =>
  iosEvent('$identify', user, daysAgo(d, 10), { $anon_distinct_id: anon });

beforeAll(async () => {
  const { token } = await newApp('login');
  await sendBatch(token, [
    iosEvent('app_opened', 'a1', daysAgo(3, 9)),
    identify('user-1', 'a1', 3),
    iosEvent('purchase', 'user-1', daysAgo(3, 11)),
    iosEvent('app_opened', 'a2', daysAgo(1, 9)),
    identify('user-1', 'a2', 1),
    iosEvent('app_opened', 'b1', daysAgo(1, 9)),
    iosEvent('app_opened', 'legacy-2', daysAgo(2, 9)),
    iosEvent('$create_alias', 'user-2', daysAgo(2, 10), { alias: 'legacy-2' }),
  ]);
  // Neither a reversed link nor relinking an id to someone else moves it.
  await sendBatch(token, [identify('a1', 'user-1', 0), identify('user-9', 'a1', 0)]);
});

const links = () =>
  env.DB.prepare("SELECT distinct_id, person FROM identities WHERE app = 'login' ORDER BY 1").all();

describe('identify', () => {
  it('links anonymous ids and aliases to their person once', async () => {
    expect((await links()).results).toEqual([
      { distinct_id: 'a1', person: 'user-1' },
      { distinct_id: 'a2', person: 'user-1' },
      { distinct_id: 'legacy-2', person: 'user-2' },
    ]);
  });

  it('counts a person on two devices as one user', async () => {
    const { body } = await tool('top_events', { app: 'login', days: 7 });
    const opened = body.rows.find((r: { event: string }) => r.event === 'app_opened');
    expect(opened).toMatchObject({ count: 4, users: 3 });
  });

  it('follows a person from anonymous events into a funnel', async () => {
    const { body } = await tool('funnel', { app: 'login', steps: ['app_opened', 'purchase'] });
    expect(body.steps.map((s: { users: number }) => s.users)).toEqual([3, 1]);
  });

  it('recent_events by person returns events of every linked id', async () => {
    const { body } = await tool('recent_events', { app: 'login', distinct_id: 'user-1' });
    const ids = new Set(body.rows.map((r: { distinct_id: string }) => r.distinct_id));
    expect(ids).toEqual(new Set(['a1', 'a2', 'user-1']));
    expect(body.rows.every((r: { user_id: string }) => r.user_id === 'user-1')).toBe(true);
  });
});
