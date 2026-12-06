# statsmcp: self-hosted PostHog alternative on Cloudflare Workers

[![CI](https://github.com/agentfirsthq/statsmcp/actions/workflows/ci.yml/badge.svg)](https://github.com/agentfirsthq/statsmcp/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) ![PostHog SDK compatible](https://img.shields.io/badge/ingest-PostHog%20SDK-blue) ![MCP: 9 tools](https://img.shields.io/badge/MCP-9%20tools-blue)

**statsmcp is a free, open-source, self-hosted PostHog alternative and analytics MCP server for indie iOS, Android and web apps.** It runs on your own Cloudflare account: one Worker accepts events from the official PostHog SDKs, stores them in D1 and answers questions about active users, funnels and retention through 9 MCP tools and a built-in dashboard. The $5 Workers Paid plan handles up to 12 million events a month and keeps about 30 million.

Point the PostHog SDK in your iOS, Android, React Native, Flutter, web or Node app at your Worker, then ask Claude Code, Cursor or Codex: "Where do people drop off in onboarding?"

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.webp">
  <img src="docs/screenshots/overview-light.webp" alt="Overview: active, new and returning users, the main funnel with where people stopped, and what they do">
</picture>

- **Your apps keep the PostHog SDK.** iOS, Android, React Native, Flutter, web and Node send to statsmcp unchanged once their host points at your Worker. Moving back to PostHog is the same one-line change.
- **Ask your agent.** "How many people finished onboarding last week, and how many of them came back?" Claude Code asks statsmcp over MCP and gets numbers, not a link to a chart.
- **Or look.** The dashboard on the same Worker shows where people drop off, who comes back and what each of them did.
- **Your data stays in your account.** One D1 database, no IP addresses stored, nothing sent anywhere else.
- **It costs $0 to $5 a month.** The Workers free plan holds about 1.5 million events, a few months for a few hundred users. The $5 Workers Paid plan holds about 30 million.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/agentfirsthq/statsmcp)

An indie app with a few hundred users needs the same answers as a big one: who comes back, where people drop off, which feature nobody uses. PostHog answers them well, but its Cloud keeps your users' events on PostHog's servers, and its self-hosted version needs a 4 vCPU, 16 GB RAM machine and is officially unsupported. statsmcp keeps the part that matters for small apps and runs on infrastructure you already have.

## Contents

- [statsmcp vs PostHog](#statsmcp-vs-posthog)
- [What you get](#what-you-get)
- [Dashboard](#dashboard)
- [Deploy](#deploy)
- [Connect your agent](#connect-your-agent)
- [Send events from your app](#send-events-from-your-app)
- [Ask your agent](#ask-your-agent)
- [SQL recipes](#sql-recipes)
- [Cost and limits](#cost)
- [Development](#development)
- [FAQ](#faq)

## statsmcp vs PostHog

statsmcp is not a full PostHog replacement. It covers product analytics: events, users, funnels, retention and breakdowns. Pick it when you want the data in your own Cloudflare account and an agent that can query it; pick PostHog when you need session replay, feature flags or experiments.

| | statsmcp | PostHog Cloud | PostHog self-hosted |
| --- | --- | --- | --- |
| Where events are stored | D1 in your Cloudflare account | PostHog servers, US or EU | Your VM |
| What you run | One Worker and one D1 database | Nothing | A VM with 4 vCPU, 16 GB RAM, 30 GB disk |
| Price for 1 million events a month | $5 Workers Paid, about $9 once the database passes 5 GB (after ~15 months) | $0 (first 1,000,000 events free) | The VM |
| Price for 5 million events a month | $5 to $9 Workers Paid; the 10 GB database holds about 6 months, so delete older events | about $153 | The VM |
| SDKs | Official PostHog SDKs, unchanged | Official PostHog SDKs | Official PostHog SDKs |
| MCP server for agents | Yes, on your Worker, read-only SQL included | Yes, hosted at `mcp.posthog.com` | Not documented |
| Dashboard | Overview, funnels, retention, users, events | Full PostHog app | Full PostHog app |
| Session replay, feature flags, surveys, experiments | No | Yes | Yes |
| Support | Open source, MIT | Yes | Officially unsupported |

PostHog figures are from [posthog.com/pricing](https://posthog.com/pricing) and [posthog.com/docs/self-host](https://posthog.com/docs/self-host), checked on 2026-12-06. The 5 million figure is 1 million free, 1 million at $0.00005 and 3 million at $0.0000343 per event. statsmcp figures assume 4 D1 row writes and about 340 bytes per event with its indexes (measured on the demo data; large event properties take more), against [D1 pricing and limits](https://developers.cloudflare.com/d1/platform/pricing/): 100,000 writes a day and a 500 MB database on Workers Free; 50 million writes a month, 5 GB storage included, $0.75 per GB-month above it and a 10 GB database on Workers Paid.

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

Average session length per day:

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

statsmcp uses D1 and one Worker. Each event is 4 row writes and about 340 bytes with its indexes. 200 users
sending 50 events a day is about 300,000 events a month, around 100 MB a month or 1.2 GB a year:

- **Workers Free:** 1.2 million writes a month fit under 100,000 a day, but the 500 MB database fills in about
  5 months. Delete old events (see [SQL recipes](#sql-recipes)) or move to Workers Paid.
- **Workers Paid ($5):** 2.4% of the 50 million included writes; the 10 GB database holds about 8 years.

Each SDK batch is one Worker request.

## Limits

- **No person properties.** `identify()` links ids into one user, but `$set` properties and `/engage`
  updates are dropped. Put what you need to split by into event properties.
- **Two people are never merged.** As in PostHog, an id linked to one user stays with them.
- **No feature flags, surveys or session replay.** The endpoints answer with nothing so the SDKs carry on.
- **One D1 database** holds up to 10 GB on Workers Paid and 500 MB on Workers Free, about 30 million and
  1.5 million events. Above a few million events a month, delete old events regularly; at millions a day,
  use PostHog.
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

## FAQ

**Is there a self-hosted PostHog alternative that runs on Cloudflare?**
statsmcp runs as one Cloudflare Worker with a D1 database and accepts events from the official PostHog SDKs. It needs no server or VM; deploy it with the Deploy to Cloudflare button and apply one migration.

**Can I keep the PostHog SDK and send events to my own backend?**
Yes. Set the SDK's host to your statsmcp Worker and its API key to the app token. Capture, identify, alias, screen and lifecycle events work unchanged; feature-flag and remote-config requests get an empty answer so the SDK carries on.

**How do I ask Claude Code or Cursor about my app's analytics?**
Add statsmcp as an MCP server with `claude mcp add --transport http statsmcp https://statsmcp.<you>.workers.dev/mcp` and your key as a Bearer header. The agent then calls tools such as `active_users`, `funnel` and `retention`, or runs read-only SQL with `run_query`.

**What is a free analytics tool for an indie iOS or Android app?**
statsmcp is free on the Cloudflare Workers free plan, which holds about 1.5 million events: a few months of data for a few hundred daily users, longer if you delete old events. The $5 Workers Paid plan holds about 30 million events.

**Does statsmcp store IP addresses or personal data?**
It stores no IP addresses and no user-given device names. Country comes from Cloudflare's request data, and everything stays in your own D1 database.

**Does statsmcp have session replay or feature flags?**
No. It covers events, users, funnels, retention and breakdowns. For session replay, feature flags, surveys or experiments, use PostHog.

## More from agentfirsthq

- [sendmcp](https://github.com/agentfirsthq/sendmcp): email for all your projects, Resend-compatible.
- [JobSearchOS](https://github.com/agentfirsthq/jobsearchos): a self-hosted job search you can hand to an AI agent.

## License

[MIT](LICENSE). Built by [agentfirsthq](https://github.com/agentfirsthq): tools that your agent can set up and
run.
