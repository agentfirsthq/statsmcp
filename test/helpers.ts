import { env, exports } from 'cloudflare:workers';
import { createApp } from '../src/apps';

export const BASE = 'https://stats.example.com';

export const newApp = (id: string) => createApp(env.DB, id);

export const gzip = async (text: string) =>
  new Uint8Array(
    await new Response(
      new Blob([text]).stream().pipeThrough(new CompressionStream('gzip')),
    ).arrayBuffer(),
  );

export const post = (path: string, body: BodyInit, headers: Record<string, string> = {}) =>
  exports.default.fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });

/** An event as posthog-ios sends it inside `batch`. */
export const iosEvent = (event: string, distinctId: string, at: Date, extra: object = {}) => ({
  uuid: crypto.randomUUID(),
  event,
  distinct_id: distinctId,
  timestamp: at.toISOString(),
  properties: {
    $lib: 'posthog-ios',
    $app_version: '1.2.0',
    $os_name: 'iOS',
    $os_version: '26.1',
    $device_model: 'iPhone17,1',
    $session_id: 'sess-1',
    $device_name: 'Anna’s iPhone',
    $sdk_debug_pending_queue_size: 3,
    ...extra,
  },
});

/** Sends events as posthog-ios does: gzip body with api_key, batch and sent_at. */
export async function sendBatch(token: string, batch: object[], sentAt = new Date()) {
  const body = JSON.stringify({ api_key: token, batch, sent_at: sentAt.toISOString() });
  return post('/batch', await gzip(body), { 'content-encoding': 'gzip' });
}

let rpcId = 0;
/** One MCP tools/call over Streamable HTTP; returns the tool's parsed JSON result. */
export async function tool(name: string, args: object = {}, key = 'test-key') {
  const res = await exports.default.fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: ++rpcId,
      method: 'tools/call',
      params: { name, arguments: args },
    }),
  });
  if (res.status !== 200) return { status: res.status, isError: true, body: {} as never };
  const raw = await res.text();
  const msg = JSON.parse(raw.match(/^data: (.*)$/m)?.[1] ?? raw) as {
    result: { content: { text: string }[]; isError?: boolean };
  };
  return {
    status: 200,
    isError: Boolean(msg.result.isError),
    // biome-ignore lint/suspicious/noExplicitAny: tests read arbitrary tool JSON
    body: JSON.parse(msg.result.content[0]?.text ?? '{}') as any,
  };
}

export const daysAgo = (d: number, hour = 12) => {
  const t = new Date(Date.now() - d * 86_400_000);
  t.setUTCHours(hour, 0, 0, 0);
  return t;
};
