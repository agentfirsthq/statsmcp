// JSON API for the dashboard under /api, guarded by the same STATS_API_KEY as /mcp.
import { z } from 'zod';
import { createApp, listApps, resolveApp } from './apps';
import { refuse } from './auth';
import { HttpError } from './lib';
import {
  breakdown,
  funnel,
  funnelBreakdown,
  funnelDropoff,
  overview,
  propertyKeys,
  recentEvents,
  retention,
  topEvents,
  users,
} from './queries';
import { deleteFunnel, listFunnels, saveFunnel } from './saved';

const days = (d: number) => z.coerce.number().int().min(1).max(730).default(d);
const name = z.string().trim().min(1).max(200);
const funnelInput = z.object({
  steps: z.array(name).min(2).max(10),
  days: days(30),
  window_hours: z.coerce
    .number()
    .int()
    .min(1)
    .max(24 * 90)
    .default(24),
});

function parse<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const r = schema.safeParse(input);
  if (!r.success) throw new HttpError(422, 'invalid_input', z.prettifyError(r.error));
  return r.data;
}

type Handler = (
  db: D1Database,
  app: string,
  req: Request,
  q: Record<string, string>,
  id: string,
) => unknown;

/** Routes under /api/apps/:app, keyed by method and the rest of the path. */
const appRoutes: [string, RegExp, Handler][] = [
  [
    'GET',
    /^overview$/,
    (db, app, _, q) => overview(db, app, parse(z.object({ days: days(30) }), q).days),
  ],
  [
    'GET',
    /^events$/,
    async (db, app, _, q) => ({
      rows: await topEvents(db, app, parse(z.object({ days: days(30) }), q).days),
    }),
  ],
  [
    'GET',
    /^breakdown$/,
    async (db, app, _, q) => {
      const a = parse(
        z.object({
          property: name,
          event: name.optional(),
          days: days(30),
          limit: z.coerce.number().int().min(1).max(200).default(20),
        }),
        q,
      );
      return { rows: await breakdown(db, app, a.property, a) };
    },
  ],
  [
    'GET',
    /^properties$/,
    async (db, app, _, q) => ({
      rows: await propertyKeys(db, app, parse(z.object({ event: name.optional() }), q).event),
    }),
  ],
  [
    'POST',
    /^funnel$/,
    async (db, app, req) => {
      const a = parse(funnelInput, await req.json());
      const opts = { days: a.days, windowHours: a.window_hours };
      const [steps, dropoffs] = await Promise.all([
        funnel(db, app, a.steps, opts),
        funnelDropoff(db, app, a.steps, opts),
      ]);
      return { steps, dropoffs };
    },
  ],
  [
    'POST',
    /^funnel\/breakdown$/,
    async (db, app, req) => {
      const a = parse(
        funnelInput.extend({
          property: name,
          limit: z.coerce.number().int().min(1).max(50).default(8),
        }),
        await req.json(),
      );
      const opts = {
        days: a.days,
        windowHours: a.window_hours,
        property: a.property,
        limit: a.limit,
      };
      return { rows: await funnelBreakdown(db, app, a.steps, opts) };
    },
  ],
  [
    'GET',
    /^retention$/,
    async (db, app, _, q) => {
      const a = parse(
        z.object({
          interval: z.enum(['day', 'week']).default('week'),
          periods: z.coerce.number().int().min(2).max(52).default(8),
          start_event: name.optional(),
          return_event: name.optional(),
        }),
        q,
      );
      return {
        rows: await retention(db, app, {
          interval: a.interval,
          periods: a.periods,
          startEvent: a.start_event,
          returnEvent: a.return_event,
        }),
      };
    },
  ],
  [
    'GET',
    /^users$/,
    async (db, app, _, q) => {
      const a = parse(
        z.object({ days: days(30), limit: z.coerce.number().int().min(1).max(1000).default(500) }),
        q,
      );
      return { rows: await users(db, app, a) };
    },
  ],
  [
    'GET',
    /^users\/(?<id>.+)$/,
    async (db, app, _req, _q, id) => {
      const [summary] = await users(db, app, { days: 730, limit: 1, userId: id });
      if (!summary) throw new HttpError(404, 'user_not_found', `No events for user ${id}`);
      const events = await recentEvents(db, app, { distinctId: id, limit: 1000 });
      return { user: summary, events };
    },
  ],
  ['GET', /^funnels$/, async (db, app) => ({ rows: await listFunnels(db, app) })],
  [
    'POST',
    /^funnels$/,
    async (db, app, req) => {
      const a = parse(funnelInput.extend({ name }), await req.json());
      return saveFunnel(db, app, a);
    },
  ],
  ['DELETE', /^funnels\/(?<id>[0-9a-f-]+)$/, (db, app, _req, _q, id) => deleteFunnel(db, app, id)],
];

export async function handleApi(req: Request, env: Env): Promise<Response> {
  const refused = await refuse(req, env);
  if (refused) return refused;
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const q = Object.fromEntries(url.searchParams);
  const db = env.DB;
  const ok = (data: unknown) => Response.json(data, { headers: { 'cache-control': 'no-store' } });

  if (path === 'apps' && req.method === 'GET')
    return ok({ host: url.origin, apps: await listApps(db) });
  if (path === 'apps' && req.method === 'POST') {
    const a = parse(z.object({ app: z.string() }), await req.json());
    return ok({ ...(await createApp(db, a.app)), host: url.origin });
  }
  const m = path.match(/^apps\/([^/]+)\/(.+)$/);
  if (m?.[1] && m[2]) {
    const rest = m[2];
    for (const [method, re, handler] of appRoutes) {
      const hit = method === req.method && rest.match(re);
      if (hit) {
        const app = await resolveApp(db, decodeURIComponent(m[1]));
        const id = decodeURIComponent(hit.groups?.id ?? '');
        return ok(await handler(db, app, req, q, id));
      }
    }
  }
  throw new HttpError(404, 'not_found', `No route ${req.method} /api/${path}`);
}
