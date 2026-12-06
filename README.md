# statsmcp

[![CI](https://github.com/agentfirsthq/statsmcp/actions/workflows/ci.yml/badge.svg)](https://github.com/agentfirsthq/statsmcp/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) ![PostHog SDK compatible](https://img.shields.io/badge/ingest-PostHog%20SDK-blue) ![MCP: 9 tools](https://img.shields.io/badge/MCP-9%20tools-blue)

**Product analytics for your apps, on your own Cloudflare.** Keep the official PostHog SDKs, point them at one Cloudflare Worker, and ask Claude Code, Cursor or Codex about users, funnels and retention over MCP, or open the built-in dashboard. One Worker, one D1 database.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.webp">
  <img src="docs/screenshots/overview-light.webp" alt="Overview: active, new and returning users, the main funnel with where people stopped, and what they do">
</picture>

- **Your apps keep the PostHog SDK.** iOS, Android, React Native, Flutter, web and Node send to statsmcp unchanged once their host points at your Worker. Moving back to PostHog is the same one-line change.
- **Ask your agent.** "How many people finished onboarding last week, and how many of them came back?" Claude Code asks statsmcp over MCP and gets numbers, not a link to a chart.
- **Or look.** The dashboard on the same Worker shows where people drop off, who comes back and what each of them did.
- **Your data stays in your account.** One D1 database, no IP addresses stored, nothing sent anywhere else.
- **It costs nothing extra.** A few hundred users fit in the free plan; the $5 Workers Paid plan covers tens of thousands.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/agentfirsthq/statsmcp)

An indie app with a few hundred users needs the same answers as a big one: who comes back, where people drop off, which feature nobody uses. PostHog answers them well, but sends your users' events to a third party and comes with a product you have to learn. statsmcp keeps the part that matters for small apps.

## Contents

- [What you get](#what-you-get)
- [Dashboard](#dashboard)
- [Deploy](#deploy)
- [Connect your agent](#connect-your-agent)
- [Send events from your app](#send-events-from-your-app)
- [Ask your agent](#ask-your-agent)
- [SQL recipes](#sql-recipes)
- [Cost and limits](#cost)
- [Development](#development)

## What you get

| Question | Tool |
| --- | --- |
| Daily, weekly or monthly active users, and how many are new | `active_users` |
| Which events happen most, and what changed since the previous period | `top_events` |
| Split by app version, OS, device, country or any event property | `breakdown` |
| How many users go from step A to B to C, within a time window | `funnel` |
| Of the users who started in a given week, how many came back later | `retention` |
| What exactly one user or one event did | `recent_events` |
| Anything else, in SQL | `run_query` (read-only) |
| Apps, their tokens and activity; adding an app | `list_apps`, `create_app` |

Every tool takes an optional `app`; with one app it can be left out. Days and weeks are in UTC, and
weeks start on Monday.

## Dashboard

The same Worker serves a dashboard at its root URL. Sign in with `STATS_API_KEY`; the key stays in
your browser and goes only to `/api` on your Worker.

- **Overview**: active, new and returning users, sessions and events against the previous period; what
  people do; who they are by version, OS, country and device.
- **Funnels**: build one from your events, see where people drop and the last thing they did before
  leaving, open any of them. Save the funnels you keep checking.
- **Retention**: daily or weekly cohorts, optionally from one start event to one return event.
- **Users**: everyone active in the period, and each person's timeline by day and session.
- **Events**: every event with its change, broken down by any property.
- **Apps**: add an app and copy its token and SDK setup.

![Funnels: conversion between steps, where the people who stopped went, and the split by version](docs/screenshots/funnels-light.webp)

<table>
  <tr>
    <td><img src="docs/screenshots/retention-light.webp" alt="Weekly retention cohorts with the average per week"></td>
    <td><img src="docs/screenshots/user-light.webp" alt="One user: device, version and country, and their events by day and session"></td>
  </tr>
  <tr>
    <td align="center">Retention: who came back, week by week</td>
    <td align="center">Users: what one person did, session by session</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/events-light.webp" alt="Events with change against the previous period, broken down by screen name"></td>
  </tr>
  <tr>
    <td colspan="2" align="center">Events: every event against the previous period, broken down by any property</td>
  </tr>
</table>

The screenshots use demo data from `scripts/seed.ts`. There is also a [video tour of the dashboard](docs/demo.mp4).

## Deploy

1. Click **Deploy to Cloudflare** above. It creates the Worker and the D1 database and asks for
   `STATS_API_KEY`, the key your agent uses to read data. Make one with `openssl rand -hex 32`.
2. Apply the database schema once:

   ```bash
   npx wrangler d1 migrations apply DB --remote
   ```

Or from a clone:

```bash
pnpm install
npx wrangler d1 create statsmcp   # put the id into wrangler.jsonc
npx wrangler secret put STATS_API_KEY
pnpm run deploy                    # applies migrations, then deploys
```

## Connect your agent

statsmcp speaks MCP over Streamable HTTP at `/mcp` with the key as a Bearer token.

```bash
claude mcp add --transport http statsmcp https://statsmcp.<you>.workers.dev/mcp \
  --header "Authorization: Bearer $STATS_API_KEY"
```

For Cursor, Codex and other clients, use the same URL and `Authorization` header. Then ask your agent to
create an app: `create_app` returns the token and host for the SDK.

## Send events from your app

Use the regular PostHog SDK with the app token as the API key and your Worker as the host. statsmcp
answers feature-flag and remote-config requests with an empty set and stores no session recordings, so
turn those off to save requests.

**iOS** ([posthog-ios](https://github.com/PostHog/posthog-ios))

```swift
import PostHog

let config = PostHogConfig(apiKey: "stm_...", host: "https://statsmcp.<you>.workers.dev")
config.preloadFeatureFlags = false
config.sessionReplay = false
PostHogSDK.shared.setup(config)

PostHogSDK.shared.capture("reader_opened", properties: ["mode": "paged"])
PostHogSDK.shared.identify(account.id) // after login, if your app has accounts
```

**Android** ([posthog-android](https://github.com/PostHog/posthog-android))

```kotlin
val config = PostHogAndroidConfig(apiKey = "stm_...", host = "https://statsmcp.<you>.workers.dev").apply {
    preloadFeatureFlags = false
    sessionReplay = false
}
PostHogAndroid.setup(context, config)
```

**Web** ([posthog-js](https://github.com/PostHog/posthog-js))

```js
posthog.init('stm_...', {
  api_host: 'https://statsmcp.<you>.workers.dev',
  person_profiles: 'identified_only',
  disable_session_recording: true,
  disable_surveys: true,
})
```

React Native, Flutter and Node take the same two values: the token and the host.

### Users and identify

Each install has an anonymous `distinct_id`. When your app calls `identify(userId)` after login, the SDK
sends a `$identify` event and statsmcp links the anonymous id to that user, so their events before and
after login, and on every device they log in from, count as one user in all tools. `alias()` links ids
the same way. An id is linked once: a later `identify` to someone else does not move it.

Keep `personProfiles` at its default (`identifiedOnly`) if you call `identify`: with `never` the SDK
skips it. Apps without accounts can set `never`; each install is then one user.

The SDKs already batch: mobile ones send every 20 events or 30 seconds in one gzip request, and statsmcp
writes a whole batch in one database call. Retries are safe, because each event's `uuid` is stored once.

### What is stored

Each event becomes one row: app, event name, `distinct_id`, time, session, app version, OS and version,
device model, country (from Cloudflare, not from the IP), SDK name, and the remaining properties as JSON.
statsmcp drops the IP address, the device name the user gave their phone and SDK bookkeeping fields.
Event times are corrected for the device clock using the SDK's `sent_at`, as PostHog does.

Mobile SDKs also send lifecycle events (`Application Installed`, `Application Opened`,
`Application Backgrounded`) and `$screen` when you track screens; they are useful for retention and can
be turned off in the SDK config.

## Ask your agent

- "How many weekly active users did mangaki have over the last two months? How many were new?"
- "Funnel: onboarding_completed, source_added, reader_opened, within one day. Where do people drop?"
- "Weekly retention for users who started in the last eight weeks."
- "Which app versions still send source_add_failed, and with which reason?"
- "Compare reader_opened by mode for iOS 26 and iOS 27."

## SQL recipes

`run_query` and `wrangler d1 execute` read the same table:

```sql
events(uuid, app, event, distinct_id, ts, session_id, app_version, os, os_version,
       device, country, lib, props)   -- ts: milliseconds UTC; props: JSON text
user_events                           -- view: events plus user_id, the linked person or distinct_id
identities(app, distinct_id, person)  -- links made by $identify and $create_alias
apps(id, token, created_at)
```

Count users with `COUNT(DISTINCT user_id)` on `user_events`, so logged-in people count once.

Median session length per day:

```sql
WITH s AS (
  SELECT date(MIN(ts) / 1000, 'unixepoch') AS day, (MAX(ts) - MIN(ts)) / 60000.0 AS minutes
  FROM events WHERE app = 'mangaki' AND session_id IS NOT NULL
  GROUP BY session_id
)
SELECT day, COUNT(*) AS sessions, ROUND(AVG(minutes), 1) AS avg_minutes FROM s GROUP BY day ORDER BY day
```

Users who tried a feature once and never again:

```sql
SELECT COUNT(*) AS one_time_users FROM (
  SELECT user_id FROM user_events WHERE app = 'mangaki' AND event = 'reader_opened'
  GROUP BY user_id HAVING COUNT(*) = 1
)
```

Values of an event property:

```sql
SELECT props ->> '$.reason' AS reason, COUNT(*) AS n
FROM events WHERE app = 'mangaki' AND event = 'source_add_failed'
GROUP BY reason ORDER BY n DESC
```

Delete events older than a year (writes are not allowed through MCP; run it yourself):

```bash
npx wrangler d1 execute DB --remote \
  --command "DELETE FROM events WHERE ts < (unixepoch() - 365 * 86400) * 1000"
```

## Cost

statsmcp uses D1 and one Worker. 200 users sending 50 events a day is about 300,000 rows a month, around
150 MB a year. On Workers Paid ($5) that is under 3% of the 50 million included row writes; the free plan
(100,000 writes a day) also fits. Each SDK batch is one Worker request.

## Limits

- **No person properties.** `identify()` links ids into one user, but `$set` properties and `/engage`
  updates are dropped. Put what you need to split by into event properties.
- **Two people are never merged.** As in PostHog, an id linked to one user stays with them.
- **No feature flags, surveys or session replay.** The endpoints answer with nothing so the SDKs carry on.
- **One D1 database** holds up to 10 GB, which at the volume above is decades of events. At millions of
  events a day, use PostHog.
- `lz64` compression from old posthog-js versions is refused; current versions send gzip.

## Development

```bash
pnpm install
cp .dev.vars.example .dev.vars   # set STATS_API_KEY
pnpm dev                          # http://localhost:8787
pnpm dev:ui                       # dashboard with hot reload, http://localhost:5173
node scripts/seed.ts              # 60 days of demo events for two apps
pnpm check                        # biome, tsc, dashboard build and tests
```

Tests run in the Workers runtime with a real D1. They send events the way posthog-ios and posthog-js do;
the release was also checked against posthog-ios 3.x.

## More from agentfirsthq

- [sendmcp](https://github.com/agentfirsthq/sendmcp): email for all your projects, Resend-compatible.
- [seoagentmcp](https://seoagentmcp.com): SEO and search traffic, answered by your agent.

## License

[MIT](LICENSE). Built by [agentfirsthq](https://agentfirsthq.com): tools that your agent can set up and
run.
