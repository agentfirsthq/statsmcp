// Fills a local statsmcp with 60 days of demo events for two apps, for trying the dashboard.
// Usage: pnpm dev, then `node scripts/seed.ts [users-per-app]`. Reads STATS_API_KEY from .dev.vars.
import { readFileSync } from 'node:fs';

const HOST = process.env.STATS_HOST ?? 'http://localhost:8787';
const KEY =
  process.env.STATS_API_KEY ??
  readFileSync('.dev.vars', 'utf8')
    .match(/^STATS_API_KEY=(.+)$/m)?.[1]
    ?.trim();
if (!KEY) throw new Error('Set STATS_API_KEY in .dev.vars');
const USERS = Number(process.argv[2] ?? 800);
const DAYS = 60;
const DAY = 86_400_000;

// Seeded, so every run tells the same story.
let seed = 42;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)] as T;
const chance = (p: number) => rand() < p;

async function api(path: string, init: RequestInit = {}) {
  const res = await fetch(`${HOST}/api${path}`, {
    ...init,
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
  });
  if (!res.ok && res.status !== 409) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json() as Promise<Record<string, unknown>>;
}

async function tokenFor(app: string) {
  await api('/apps', { method: 'POST', body: JSON.stringify({ app }) });
  const { apps } = (await api('/apps')) as { apps: { app: string; token: string }[] };
  const token = apps.find((a) => a.app === app)?.token;
  if (!token) throw new Error(`No token for ${app}`);
  return token;
}

type Event = { event: string; at: number; props?: Record<string, unknown> };
type Platform = {
  lib: string;
  os: string[];
  devices: string[];
  screen: (name: string) => Event['event'];
  screenProp: string;
};

const IOS: Platform = {
  lib: 'posthog-ios',
  os: ['iOS'],
  devices: ['iPhone17,1', 'iPhone17,2', 'iPhone16,2', 'iPhone15,4', 'iPhone14,7'],
  screen: () => '$screen',
  screenProp: '$screen_name',
};
const WEB: Platform = {
  lib: 'web',
  os: ['Mac OS X', 'Windows', 'iOS', 'Android'],
  devices: ['Desktop', 'Desktop', 'Mobile'],
  screen: () => '$pageview',
  screenProp: '$pathname',
};

/**
 * One user's life: a first session through onboarding, then return visits that thin out.
 * v1.5.0 (the last ~18 days) breaks the paywall, so purchases drop while sign-ups grow.
 */
function life(start: number, p: Platform, steps: string[], screens: string[]) {
  const out: Event[] = [];
  let t = start;
  const at = (minutes: number) => {
    t += minutes * 60_000 * (0.5 + rand());
    return t;
  };
  const broken = start > Date.now() - 18 * DAY;
  const screen = (name: string) => ({
    event: p.screen(name),
    at: at(0.5),
    props: { [p.screenProp]: name },
  });

  out.push({ event: 'Application Opened', at: at(0) });
  out.push({ event: steps[0] as string, at: at(0.2) });
  out.push(screen(screens[0] as string));
  const keep = [0.72, broken ? 0.45 : 0.62, broken ? 0.05 : 0.14];
  for (const [i, step] of steps.slice(1).entries()) {
    if (!chance(keep[i] ?? 0.5)) {
      if (chance(0.6)) out.push(screen(pick(screens)));
      out.push({ event: 'Application Backgrounded', at: at(1) });
      break;
    }
    if (i === 1) out.push(screen(screens[1] as string));
    out.push({ event: step, at: at(1) });
  }

  // Return visits: likelier for buyers, decaying with age.
  const loyal = out.some((e) => e.event === steps.at(-1)) ? 0.75 : 0.35;
  for (let day = 1; day < DAYS && start + day * DAY < Date.now(); day++) {
    if (!chance(loyal * Math.exp(-day / 9) + 0.02)) continue;
    t = start + day * DAY + rand() * 12 * 3_600_000;
    if (t > Date.now()) break;
    out.push({ event: 'Application Opened', at: at(0) });
    out.push(screen('Home'));
    for (let n = Math.floor(rand() * 5); n > 0; n--)
      out.push({ event: pick(['habit_checked', 'habit_checked', 'note_created']), at: at(2) });
    if (chance(0.3)) out.push(screen(pick(screens)));
    out.push({ event: 'Application Backgrounded', at: at(3) });
  }
  return out;
}

async function seedApp(app: string, p: Platform, steps: string[], screens: string[]) {
  const token = await tokenFor(app);
  const countries = ['US', 'US', 'US', 'DE', 'GB', 'SE', 'BR', 'IN', 'JP', 'FR'];
  const batch: object[] = [];
  let sent = 0;
  const flush = async () => {
    if (!batch.length) return;
    const body = JSON.stringify({
      api_key: token,
      batch: batch.splice(0),
      sent_at: new Date().toISOString(),
    });
    const res = await fetch(`${HOST}/batch`, { method: 'POST', body });
    if (!res.ok) throw new Error(`/batch: ${res.status} ${await res.text()}`);
    sent += ((await res.json()) as { inserted: number }).inserted;
  };

  for (let u = 0; u < USERS; u++) {
    // Sign-ups grow over the 60 days: half spread evenly, half weighted to recent days.
    const age = chance(0.6) ? rand() : 1 - Math.sqrt(rand());
    const start = Date.now() - DAYS * DAY * age - rand() * 3_600_000;
    const id = `${app}-user-${u}`;
    const version = start > Date.now() - 18 * DAY ? '1.5.0' : pick(['1.3.2', '1.4.0', '1.4.0']);
    const base = {
      $lib: p.lib,
      $app_version: version,
      $os_name: pick(p.os),
      $os_version: pick(['26.1', '26.0', '18.6']),
      $device_model: pick(p.devices),
      $geoip_country_code: pick(countries),
    };
    let session = crypto.randomUUID();
    let last = 0;
    for (const e of life(start, p, steps, screens)) {
      if (e.at - last > 30 * 60_000) session = crypto.randomUUID();
      last = e.at;
      batch.push({
        uuid: crypto.randomUUID(),
        event: e.event,
        distinct_id: id,
        timestamp: new Date(e.at).toISOString(),
        properties: { ...base, $session_id: session, ...e.props },
      });
    }
    if (batch.length > 2000) await flush();
    if (u % 100 === 99) console.log(`${app}: ${u + 1}/${USERS} users, ${sent} events`);
  }
  await flush();
  console.log(`${app}: done, ${sent} events`);
}

await seedApp(
  'habits-ios',
  IOS,
  ['onboarding_started', 'signed_up', 'paywall_shown', 'purchase'],
  ['Welcome', 'Paywall', 'Settings', 'Stats'],
);
await seedApp(
  'notes-web',
  WEB,
  ['onboarding_started', 'signed_up', 'paywall_shown', 'purchase'],
  ['/welcome', '/pricing', '/settings', '/notes'],
);
