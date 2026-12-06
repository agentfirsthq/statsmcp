import { appForToken } from './apps';
import { insertRows, readPayload, tokenOf, toRows } from './ingest';
import { HttpError } from './lib';
import { handleMcp } from './mcp/server';

/** Capture paths of the PostHog SDKs: mobile and Node use /batch, posthog-js /e and /i/v0/e. */
const CAPTURE = /^\/(batch|e|capture|track|i\/v0\/e)\/?$/;
/** Person property updates (/engage) are accepted and dropped; identities come from $identify events. */
const IGNORED = /^\/engage\/?$/;
const FLAGS = /^\/(flags|decide)\/?$/;
const REMOTE_CONFIG = /^\/array\/[^/]+\/config(\.js)?$/;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, content-encoding',
  'access-control-max-age': '86400',
};

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { ...CORS, 'cache-control': 'no-store' } });

/** No flags and no recordings, so SDKs that ask carry on without them. */
const EMPTY_FLAGS = {
  flags: {},
  featureFlags: {},
  featureFlagPayloads: {},
  errorsWhileComputingFlags: false,
  sessionRecording: false,
  supportedCompression: ['gzip', 'gzip-js'],
};

async function capture(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const payload = await readPayload(req);
  const token = tokenOf(payload, url);
  if (!token) throw new HttpError(401, 'missing_token', 'Send the app token as api_key');
  const app = await appForToken(env.DB, token);
  if (!app) throw new HttpError(401, 'invalid_token', 'Unknown app token');
  const { rows, skipped, links } = toRows(payload, url);
  const country = (req.cf?.country as string | undefined) ?? null;
  const inserted = await insertRows(env.DB, app, country, rows, links);
  return json({ status: 1, received: rows.length, inserted, skipped });
}

export default {
  async fetch(req, env): Promise<Response> {
    const { pathname } = new URL(req.url);
    try {
      if (pathname === '/mcp') return await handleMcp(req, env);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
      if (CAPTURE.test(pathname) && req.method === 'POST') return await capture(req, env);
      if (IGNORED.test(pathname)) return json({ status: 1 });
      if (FLAGS.test(pathname)) return json(EMPTY_FLAGS);
      if (REMOTE_CONFIG.test(pathname))
        return pathname.endsWith('.js')
          ? new Response('', { headers: { ...CORS, 'content-type': 'application/javascript' } })
          : json({
              sessionRecording: false,
              hasFeatureFlags: false,
              supportedCompression: ['gzip'],
            });
      if (pathname === '/' && req.method === 'GET')
        return new Response(
          `statsmcp ${env.VERSION}\nProduct analytics on your own Cloudflare: https://github.com/agentfirsthq/statsmcp\n`,
          { headers: { 'content-type': 'text/plain; charset=utf-8' } },
        );
      return json({ error: 'not_found' }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.name, message: e.message }, e.status);
      throw e;
    }
  },
} satisfies ExportedHandler<Env>;
