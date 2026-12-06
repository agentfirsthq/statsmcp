/* biome-ignore-all lint/suspicious/noExplicitAny: response bodies are checked by the assertions */
import { exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASE, daysAgo, iosEvent, newApp, sendBatch } from './helpers';

const api = async (path: string, init: RequestInit = {}, key = 'test-key') => {
  const res = await exports.default.fetch(`${BASE}/api${path}`, {
    ...init,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
  });
  return { status: res.status, body: (await res.json()) as Record<string, any> };
};
const post = (path: string, body: object) =>
  api(path, { method: 'POST', body: JSON.stringify(body) });

// App "shop": three people start onboarding. p1 buys; p2 stops on the paywall screen; p3 stops at
// sign-up and then only backgrounds the app, which must not count as where they stopped.
beforeAll(async () => {
  const { token } = await newApp('shop');
  const screen = (user: string, d: number, h: number, name: string) =>
    iosEvent('$screen', user, daysAgo(d, h), { $screen_name: name });
  await sendBatch(token, [
    iosEvent('onboarding_started', 'p1', daysAgo(3, 9)),
    iosEvent('signed_up', 'p1', daysAgo(3, 10)),
    iosEvent('purchase', 'p1', daysAgo(3, 11)),
    iosEvent('onboarding_started', 'p2', daysAgo(2, 9)),
    iosEvent('signed_up', 'p2', daysAgo(2, 9)),
    screen('p2', 2, 10, 'Paywall'),
    iosEvent('onboarding_started', 'p3', daysAgo(1, 9)),
    screen('p3', 1, 9, 'Sign up'),
    iosEvent('Application Backgrounded', 'p3', daysAgo(1, 10)),
    iosEvent('onboarding_started', 'old', daysAgo(40, 9)),
  ]);
});

describe('api', () => {
  it('needs the bearer key', async () => {
    expect((await api('/apps', {}, 'wrong')).status).toBe(401);
  });

  it('lists and creates apps', async () => {
    const created = await post('/apps', { app: 'second' });
    expect(created.body).toMatchObject({ app: 'second', host: BASE });
    const { body } = await api('/apps');
    expect(body.apps).toEqual(
      expect.arrayContaining([expect.objectContaining({ app: 'shop', users_7d: 3 })]),
    );
  });

  it('overview compares with the previous period', async () => {
    const { body } = await api('/apps/shop/overview?days=30');
    expect(body).toMatchObject({
      users: { value: 3, previous: 1 },
      new_users: { value: 3, previous: 1 },
      returning_users: { value: 0, previous: 0 },
    });
    const series = body.series as { day: string; users: number }[];
    expect(series).toHaveLength(30);
    expect(series.at(-2)?.users).toBe(1);
  });

  it('funnel says where people stopped', async () => {
    const { body } = await post('/apps/shop/funnel', {
      steps: ['onboarding_started', 'signed_up', 'purchase'],
    });
    expect((body.steps as { users: number }[]).map((s) => s.users)).toEqual([3, 2, 1]);
    expect(body.dropoffs).toEqual([
      {
        after_step: 1,
        users: 1,
        last_action: [{ action: 'Screen: Sign up', users: 1 }],
        sample_users: ['p3'],
      },
      {
        after_step: 2,
        users: 1,
        last_action: [{ action: 'Screen: Paywall', users: 1 }],
        sample_users: ['p2'],
      },
    ]);
  });

  it('a drop-off reason is the last action inside the funnel window', async () => {
    const { body } = await post('/apps/shop/funnel', {
      steps: ['onboarding_started', 'signed_up', 'purchase'],
      window_hours: 1,
    });
    // p1 buys two hours after onboarding, so inside the window they stopped at signed_up.
    expect(body.dropoffs[1].users).toBe(2);
    expect(body.dropoffs[1].last_action).toEqual(
      expect.arrayContaining([
        { action: 'signed_up', users: 1 },
        { action: 'Screen: Paywall', users: 1 },
      ]),
    );
  });

  it('splits a funnel by the value people entered it with', async () => {
    const { body } = await post('/apps/shop/funnel/breakdown', {
      steps: ['onboarding_started', 'signed_up', 'purchase'],
      property: 'os',
    });
    expect(body.rows).toEqual([{ value: 'iOS', users: [3, 2, 1] }]);
  });

  it('users and one user with their events', async () => {
    const list = await api('/apps/shop/users?days=30');
    expect((list.body.rows as { user_id: string }[]).map((r) => r.user_id)).toEqual([
      'p3',
      'p2',
      'p1',
    ]);
    const one = await api('/apps/shop/users/p1');
    expect(one.body.user).toMatchObject({ user_id: 'p1', events: 3, os: 'iOS' });
    expect((one.body.events as unknown[]).length).toBe(3);
    expect((await api('/apps/shop/users/nobody')).status).toBe(404);
  });

  it('property keys include screen names', async () => {
    const { body } = await api('/apps/shop/properties');
    expect(body.rows).toEqual([{ key: '$screen_name', events: 2 }]);
  });

  it('saves, lists and deletes funnels', async () => {
    const saved = await post('/apps/shop/funnels', {
      name: 'Onboarding to purchase',
      steps: ['onboarding_started', 'purchase'],
      window_hours: 48,
    });
    const list = await api('/apps/shop/funnels');
    expect(list.body.rows).toEqual([
      expect.objectContaining({ name: 'Onboarding to purchase', window_hours: 48 }),
    ]);
    const del = await api(`/apps/shop/funnels/${saved.body.id}`, { method: 'DELETE' });
    expect(del.body).toEqual({ deleted: true });
  });

  it('refuses bad input and unknown apps', async () => {
    expect((await post('/apps/shop/funnel', { steps: ['one'] })).status).toBe(422);
    expect((await api('/apps/nope/overview')).status).toBe(404);
  });
});
