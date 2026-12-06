import { z } from 'zod';
import { createApp, listApps, resolveApp } from '../apps';
import {
  activeUsers,
  breakdown,
  funnel,
  recentEvents,
  retention,
  runQuery,
  topEvents,
} from '../queries';

export interface ToolCtx {
  env: Env;
  /** This Worker's origin, the host SDKs send to. */
  origin: string;
}

export interface Tool {
  name: string;
  description: string;
  input: z.ZodObject;
  write?: boolean;
  run: (args: Record<string, unknown>, t: ToolCtx) => Promise<unknown>;
}

const app = z
  .string()
  .optional()
  .describe('App id from list_apps. May be left out when there is only one app.');
const days = (d: number) =>
  z.number().int().min(1).max(730).default(d).describe('How many days back from now');

/** Results with no rows say why, so the agent does not read an empty list as "zero users". */
const withNote = (rows: unknown[], note: string) => (rows.length ? { rows } : { rows, note });
const NO_EVENTS =
  'No events in this range. Check the app sends to this host with its token (list_apps, recent_events).';

const SCHEMA = `events(uuid, app, event, distinct_id, ts INTEGER ms UTC, session_id, app_version, os,
os_version, device, country, lib, props JSON); view user_events = events + user_id (the identified
person for ids linked by $identify, else distinct_id): count users with COUNT(DISTINCT user_id) on
user_events; identities(app, distinct_id, person); apps(id, token, created_at). Read props with
json_extract(props, '$.key'); days with date(ts / 1000, 'unixepoch').`;

export const tools: Tool[] = [
  {
    name: 'list_apps',
    description:
      'Apps with their ingestion token, events and users in the last 7 days and the last event time. Start here.',
    input: z.object({}),
    run: async (_, t) => {
      const apps = await listApps(t.env.DB);
      return { host: t.origin, apps };
    },
  },
  {
    name: 'create_app',
    description:
      'Creates an app and returns its token. Point any PostHog SDK at `host` with this token as the API key.',
    input: z.object({
      app: z.string().describe('Lowercase id, e.g. "mangaki" or "autokeep-ios"'),
    }),
    write: true,
    run: async (a, t) => ({
      ...(await createApp(t.env.DB, a.app as string)),
      host: t.origin,
      setup:
        'PostHog SDK: apiKey = token, host = host. Turn off feature flag preloading and session replay; this server answers flags with an empty set and stores no recordings.',
    }),
  },
  {
    name: 'active_users',
    description:
      'Active and new users (distinct ids) and event counts per day, week or month. New = first event ever in that period.',
    input: z.object({
      app,
      interval: z.enum(['day', 'week', 'month']).default('day'),
      days: days(30),
    }),
    run: async (a, t) => {
      const id = await resolveApp(t.env.DB, a.app as string | undefined);
      const rows = await activeUsers(
        t.env.DB,
        id,
        a.interval as 'day' | 'week' | 'month',
        a.days as number,
      );
      return { app: id, ...withNote(rows, NO_EVENTS) };
    },
  },
  {
    name: 'top_events',
    description:
      'Every event name with count and unique users in the last N days, and change against the N days before.',
    input: z.object({ app, days: days(7) }),
    run: async (a, t) => {
      const id = await resolveApp(t.env.DB, a.app as string | undefined);
      return { app: id, ...withNote(await topEvents(t.env.DB, id, a.days as number), NO_EVENTS) };
    },
  },
  {
    name: 'breakdown',
    description:
      'Counts and unique users split by a property: a column (event, app_version, os, os_version, device, country, lib) or any key in event properties (e.g. "mode", "$screen_name").',
    input: z.object({
      app,
      property: z.string(),
      event: z.string().optional().describe('Only this event'),
      days: days(30),
      limit: z.number().int().min(1).max(200).default(50),
    }),
    run: async (a, t) => {
      const id = await resolveApp(t.env.DB, a.app as string | undefined);
      const rows = await breakdown(t.env.DB, id, a.property as string, {
        event: a.event as string | undefined,
        days: a.days as number,
        limit: a.limit as number,
      });
      return { app: id, ...withNote(rows, NO_EVENTS) };
    },
  },
  {
    name: 'funnel',
    description:
      'Ordered conversion through 2-10 events per user: how many reach each step after the previous one, within a time window from the first step.',
    input: z.object({
      app,
      steps: z.array(z.string()).min(2).max(10),
      days: days(30),
      window_hours: z.number().int().min(1).max(2160).default(168),
    }),
    run: async (a, t) => {
      const id = await resolveApp(t.env.DB, a.app as string | undefined);
      const steps = await funnel(t.env.DB, id, a.steps as string[], {
        days: a.days as number,
        windowHours: a.window_hours as number,
      });
      return {
        app: id,
        steps,
        ...(steps[0]?.users ? {} : { note: `No user did "${steps[0]?.event}" in this range.` }),
      };
    },
  },
  {
    name: 'retention',
    description:
      'Cohort retention: users grouped by the period of their first start_event (default: first event at all), and the share with a return_event (default: any) n periods later. n=0 is the first period.',
    input: z.object({
      app,
      interval: z.enum(['day', 'week']).default('week'),
      periods: z.number().int().min(1).max(52).default(8).describe('Cohorts to cover'),
      start_event: z.string().optional(),
      return_event: z.string().optional(),
    }),
    run: async (a, t) => {
      const id = await resolveApp(t.env.DB, a.app as string | undefined);
      const rows = await retention(t.env.DB, id, {
        interval: a.interval as 'day' | 'week',
        periods: a.periods as number,
        startEvent: a.start_event as string | undefined,
        returnEvent: a.return_event as string | undefined,
      });
      return { app: id, ...withNote(rows, 'No users started in this range.') };
    },
  },
  {
    name: 'recent_events',
    description:
      'Latest raw events with all properties, newest first. Use it to check that an integration sends what you expect.',
    input: z.object({
      app,
      event: z.string().optional(),
      distinct_id: z
        .string()
        .optional()
        .describe('A distinct_id or an identified user id; returns events of all ids linked to it'),
      limit: z.number().int().min(1).max(100).default(20),
    }),
    run: async (a, t) => {
      const id = await resolveApp(t.env.DB, a.app as string | undefined);
      const rows = await recentEvents(t.env.DB, id, {
        event: a.event as string | undefined,
        distinctId: a.distinct_id as string | undefined,
        limit: a.limit as number,
      });
      return { app: id, ...withNote(rows, 'No events yet for this app.') };
    },
  },
  {
    name: 'run_query',
    description: `Read-only SQLite (D1) query for what the other tools do not cover; up to 500 rows. One SELECT or WITH, no ";". Tables: ${SCHEMA}`,
    input: z.object({ sql: z.string() }),
    run: async (a, t) => runQuery(t.env.DB, a.sql as string),
  },
];
