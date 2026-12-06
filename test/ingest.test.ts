import { env, exports } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { BASE, gzip, iosEvent, newApp, post, sendBatch } from './helpers';

let token: string;
beforeAll(async () => {
  token = (await newApp('demo')).token;
});

const rows = (where = '1=1') =>
  env.DB.prepare(`SELECT * FROM events WHERE ${where} ORDER BY ts`).all<
    Record<string, string | number | null>
  >();

describe('capture', () => {
  it('stores a gzipped posthog-ios batch with columns, props and no IP', async () => {
    const ev = iosEvent('reader_opened', 'dev-1', new Date(), { mode: 'webtoon', $ip: '1.2.3.4' });
    const res = await sendBatch(token, [ev]);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ received: 1, inserted: 1, skipped: 0 });

    const [row] = (await rows(`uuid = '${ev.uuid}'`)).results;
    expect(row).toMatchObject({
      app: 'demo',
      event: 'reader_opened',
      distinct_id: 'dev-1',
      session_id: 'sess-1',
      app_version: '1.2.0',
      os: 'iOS',
      os_version: '26.1',
      device: 'iPhone17,1',
      lib: 'posthog-ios',
    });
    expect(JSON.parse(String(row?.props))).toEqual({ mode: 'webtoon' });
  });

  it('ignores a retried batch', async () => {
    const ev = iosEvent('retry_me', 'dev-2', new Date());
    await sendBatch(token, [ev]);
    const res = await sendBatch(token, [ev]);
    expect(await res.json()).toMatchObject({ received: 1, inserted: 0 });
    expect((await rows(`event = 'retry_me'`)).results).toHaveLength(1);
  });

  it('corrects the device clock with sent_at', async () => {
    // The phone's clock runs an hour ahead of the server.
    const ahead = 3_600_000;
    const happened = Date.now() - 60_000;
    const ev = iosEvent('skewed', 'dev-3', new Date(happened + ahead));
    await sendBatch(token, [ev], new Date(Date.now() + ahead));
    const [row] = (await rows(`event = 'skewed'`)).results;
    expect(Math.abs(Number(row?.ts) - happened)).toBeLessThan(5_000);
  });

  it('writes a batch larger than one D1 statement', async () => {
    const big = 'x'.repeat(10_000);
    const batch = Array.from({ length: 150 }, (_, i) =>
      iosEvent('bulk', `bulk-${i}`, new Date(), { note: big }),
    );
    const res = await sendBatch(token, batch);
    expect(await res.json()).toMatchObject({ received: 150, inserted: 150 });
  });

  it('accepts posthog-js: an array to /e/ with the token in properties', async () => {
    const body = JSON.stringify([
      {
        event: '$pageview',
        properties: { token, distinct_id: 'web-1', $current_url: 'https://x.dev/' },
        timestamp: new Date().toISOString(),
      },
    ]);
    const res = await post(`/e/?compression=gzip-js&_=${Date.now()}`, await gzip(body), {
      'content-type': 'text/plain',
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    const [row] = (await rows(`distinct_id = 'web-1'`)).results;
    expect(JSON.parse(String(row?.props))).toEqual({ $current_url: 'https://x.dev/' });
  });

  it('accepts a single event and the data=<base64> form', async () => {
    const single = { api_key: token, event: 'single', distinct_id: 'one' };
    expect((await post('/i/v0/e/', JSON.stringify(single))).status).toBe(200);
    const form = `data=${encodeURIComponent(btoa(JSON.stringify({ ...single, event: 'form' })))}`;
    const res = await post('/capture/', form, {
      'content-type': 'application/x-www-form-urlencoded',
    });
    expect(res.status).toBe(200);
    expect((await rows(`event IN ('single', 'form')`)).results).toHaveLength(2);
  });

  it('skips events without a name or distinct id', async () => {
    const res = await sendBatch(token, [{ event: 'no_id' }, { distinct_id: 'no-name' }]);
    expect(await res.json()).toMatchObject({ received: 0, skipped: 2 });
  });

  it('refuses unknown tokens, bad bodies and lz64', async () => {
    expect((await sendBatch('stm_nope', [iosEvent('x', 'y', new Date())])).status).toBe(401);
    expect((await post('/batch', '{"batch": []}')).status).toBe(401);
    expect((await post('/batch', 'not json')).status).toBe(400);
    expect((await post('/e/?compression=lz64', 'abc')).status).toBe(400);
  });

  it('refuses a gzip body that inflates past 5 MB', async () => {
    const bomb = await gzip(JSON.stringify({ api_key: token, pad: 'a'.repeat(6 * 1024 * 1024) }));
    expect((await post('/batch', bomb)).status).toBe(413);
  });
});

describe('other SDK endpoints', () => {
  it('answers flags and remote config with nothing', async () => {
    const flags = await post('/flags/?v=2', JSON.stringify({ api_key: token, distinct_id: 'a' }));
    expect(await flags.json()).toMatchObject({ featureFlags: {}, flags: {} });
    const config = await exports.default.fetch(`${BASE}/array/${token}/config`);
    expect(config.status).toBe(200);
    expect((await post('/engage/', '{}')).status).toBe(200);
  });

  it('answers CORS preflight', async () => {
    const res = await exports.default.fetch(`${BASE}/e/`, { method: 'OPTIONS' });
    expect(res.status).toBe(204);
  });
});
