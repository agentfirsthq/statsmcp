// Response shapes of the Worker's /api routes (src/api.ts).

export type Metric = { value: number; previous: number };

export type AppRow = {
  app: string;
  token: string;
  created_at: string;
  events_7d: number;
  users_7d: number;
  last_event_at: string | null;
};
export type Apps = { host: string; apps: AppRow[] };
export type CreatedApp = { app: string; token: string; host: string };

export type Overview = {
  days: number;
  users: Metric;
  new_users: Metric;
  returning_users: Metric;
  sessions: Metric;
  events: Metric;
  series: { day: string; users: number; previous: number }[];
};

export type EventRow = {
  event: string;
  count: number;
  users: number;
  previous_count: number;
  change_pct: number | null;
};

export type BreakdownRow = { value: unknown; count: number; users: number };
export type PropertyKey = { key: string; events: number };

export type FunnelStep = {
  step: number;
  event: string;
  users: number;
  pct_of_first: number | null;
  pct_of_previous: number | null;
};
export type Dropoff = {
  after_step: number;
  users: number;
  last_action: { action: string | null; users: number }[];
  sample_users: string[];
};
export type Funnel = { steps: FunnelStep[]; dropoffs: Dropoff[] };
/** `users[k]`: how many in the group reached step k+1. */
export type FunnelGroup = { value: unknown; users: number[] };
export type SavedFunnel = {
  id: string;
  name: string;
  steps: string[];
  window_hours: number;
  created_at: string;
};

export type Cohort = {
  cohort: string;
  users: number;
  retained: { n: number; users: number; pct: number }[];
};

export type UserRow = {
  user_id: string;
  first_seen: string;
  last_seen: string;
  events: number;
  sessions: number;
  active_days: number;
  ids: number;
  identified: boolean;
  app_version: string | null;
  os: string | null;
  os_version: string | null;
  device: string | null;
  country: string | null;
};
export type UserEvent = {
  uuid: string;
  event: string;
  distinct_id: string;
  user_id: string;
  ts: string;
  session_id: string | null;
  app_version: string | null;
  os: string | null;
  device: string | null;
  country: string | null;
  props: Record<string, unknown> | null;
};
export type UserDetail = { user: UserRow; events: UserEvent[] };

export type Rows<T> = { rows: T[] };
