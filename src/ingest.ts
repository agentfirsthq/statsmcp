// PostHog-compatible capture: the official SDKs (iOS, Android, Flutter, React Native, JS, Node)
// send here unchanged once their host points at this Worker.
import { HttpError } from './lib';

/** Compressed and decompressed bodies above this are refused, which also caps gzip bombs. */
const MAX_BODY = 5 * 1024 * 1024;
/** D1 refuses bound values over 2 MB, so each INSERT carries at most this much JSON. */
const MAX_CHUNK = 1024 * 1024;
const MAX_PROPS = 16 * 1024;
const MAX_NAME = 200;

/**
 * Not kept in props: values stored as columns, the client IP, the project token, the user-set device
 * name, and SDK bookkeeping that would add ~400 bytes to every row without answering any question.
 */
const DROPPED = new Set([
  'token',
  'distinct_id',
  '$session_id',
  '$app_version',
  '$os',
  '$os_name',
  '$os_version',
  '$device_model',
  '$lib',
  '$ip',
  '$device_name',
  '$device_manufacturer',
  '$app_namespace',
  '$lib_version',
  '$recording_status',
  '$process_person_profile',
  '$is_identified',
  '$sdk_debug_pending_queue_size',
  '$sdk_debug_session_start',
]);

type Json = Record<string, unknown>;

/** `from` (an anonymous id or alias) belongs to the same person as `to`. */
export interface Link {
  from: string;
  to: string;
}

export interface Row {
  u: string;
  e: string;
  d: string;
  t: number;
  s?: string;
  v?: string;
  o?: string;
  ov?: string;
  dv?: string;
  l?: string;
  p?: Json;
}

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = MAX_NAME) =>
  typeof v === 'string' && v.length > 0
    ? v.slice(0, max)
    : typeof v === 'number'
      ? String(v)
      : undefined;

async function readLimited(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size > MAX_BODY) throw new HttpError(413, 'payload_too_large', 'Body over 5 MB');
    chunks.push(chunk);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

/** Plain JSON, gzip (detected by magic bytes, whatever the headers say) or the `data=<base64>` form. */
export async function readPayload(req: Request): Promise<unknown> {
  const url = new URL(req.url);
  if (url.searchParams.get('compression') === 'lz64')
    throw new HttpError(400, 'unsupported_compression', 'lz64 is not supported; use gzip-js');
  if (!req.body) throw new HttpError(400, 'empty_body', 'No body');
  let bytes = await readLimited(req.body);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    try {
      bytes = await readLimited(
        new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
      );
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, 'invalid_gzip', 'Body is not valid gzip');
    }
  }
  let text = new TextDecoder().decode(bytes).trim();
  if (text.startsWith('data=')) {
    const data = new URLSearchParams(text).get('data') ?? '';
    try {
      text = new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    } catch {
      throw new HttpError(400, 'invalid_body', 'data= is not base64');
    }
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', 'Body is not JSON');
  }
}

/** The project token from the body, the first event's properties, or the query string. */
export function tokenOf(payload: unknown, url: URL): string | undefined {
  const first = Array.isArray(payload)
    ? payload[0]
    : isObject(payload) && Array.isArray(payload.batch)
      ? payload.batch[0]
      : payload;
  const fromEvent =
    isObject(first) && isObject(first.properties) ? first.properties.token : undefined;
  const p = isObject(payload) ? payload : {};
  return (
    str(p.api_key) ??
    str(p.token) ??
    str(isObject(first) ? first.api_key : undefined) ??
    str(fromEvent) ??
    str(url.searchParams.get('token')) ??
    str(url.searchParams.get('api_key'))
  );
}

/**
 * Turns any capture payload into rows. Device clocks drift, so like PostHog the event time is shifted
 * by (server now - sent_at); events without a time get `now - offset`, or now.
 */
export function toRows(
  payload: unknown,
  url: URL,
  now = Date.now(),
): { rows: Row[]; skipped: number; links: Link[] } {
  const events: unknown[] = Array.isArray(payload)
    ? payload
    : isObject(payload) && Array.isArray(payload.batch)
      ? payload.batch
      : [payload];
  // Mobile SDKs put sent_at in the body; posthog-js sends the time as `_` in the query string.
  const sentAt =
    isObject(payload) && payload.sent_at
      ? Date.parse(String(payload.sent_at))
      : Number(url.searchParams.get('_'));
  const skew = Number.isFinite(sentAt) && sentAt > 0 ? now - sentAt : 0;

  const rows: Row[] = [];
  const links: Link[] = [];
  let skipped = 0;
  for (const ev of events) {
    if (!isObject(ev)) {
      skipped++;
      continue;
    }
    const props = isObject(ev.properties) ? ev.properties : {};
    const event = str(ev.event);
    const distinctId = str(ev.distinct_id) ?? str(props.distinct_id) ?? str(props.$device_id);
    if (!event || !distinctId) {
      skipped++;
      continue;
    }
    // identify() sends the id it replaces as $anon_distinct_id; alias() sends the other id as alias.
    const linked =
      event === '$identify'
        ? str(props.$anon_distinct_id)
        : event === '$create_alias'
          ? str(props.alias)
          : undefined;
    if (linked && linked !== distinctId) links.push({ from: linked, to: distinctId });

    const stamped = Date.parse(String(ev.timestamp ?? ''));
    const offset = Number(ev.offset);
    let t = Number.isFinite(stamped)
      ? stamped + skew
      : Number.isFinite(offset) && offset >= 0
        ? now - offset
        : now;
    if (t > now + 60_000) t = now;

    const kept: Json = {};
    for (const [k, v] of Object.entries(props)) if (!DROPPED.has(k)) kept[k] = v;
    const keptJson = JSON.stringify(kept);
    const row: Row = {
      u: str(ev.uuid, 64) ?? crypto.randomUUID(),
      e: event,
      d: distinctId,
      t: Math.round(t),
    };
    const set = (key: Exclude<keyof Row, 'u' | 'e' | 'd' | 't' | 'p'>, v: unknown) => {
      const s = str(v);
      if (s) row[key] = s;
    };
    set('s', props.$session_id);
    set('v', props.$app_version);
    set('o', props.$os ?? props.$os_name);
    set('ov', props.$os_version);
    set('dv', props.$device_model ?? props.$device_type);
    set('l', props.$lib);
    if (keptJson !== '{}')
      row.p = keptJson.length <= MAX_PROPS ? kept : { $props_dropped: keptJson.length };
    rows.push(row);
  }
  return { rows, skipped, links };
}

const INSERT = `INSERT OR IGNORE INTO events
  (uuid, app, event, distinct_id, ts, session_id, app_version, os, os_version, device, country, lib, props)
  SELECT value->>'u', ?1, value->>'e', value->>'d', value->>'t', value->>'s', value->>'v', value->>'o',
         value->>'ov', value->>'dv', ?2, value->>'l', value->'p'
  FROM json_each(?3)`;

/**
 * Links `from` to the person `to` belongs to. An id already linked keeps its person, as in PostHog,
 * and a link that would point an id at itself is skipped.
 */
const LINK = `INSERT OR IGNORE INTO identities (app, distinct_id, person)
  SELECT ?1, ?2, p FROM (
    SELECT COALESCE((SELECT person FROM identities WHERE app = ?1 AND distinct_id = ?3), ?3) AS p
  ) WHERE p != ?2`;

/**
 * Writes rows in as few statements as D1 allows: one JSON array per statement, unpacked by json_each,
 * because D1 caps bound parameters at 100 per query. Duplicate uuids (SDK retries) are ignored.
 */
export async function insertRows(
  db: D1Database,
  app: string,
  country: string | null,
  rows: Row[],
  links: Link[] = [],
) {
  const statements: D1PreparedStatement[] = [];
  let chunk: string[] = [];
  let size = 0;
  const flush = () => {
    if (chunk.length)
      statements.push(db.prepare(INSERT).bind(app, country, `[${chunk.join(',')}]`));
    chunk = [];
    size = 0;
  };
  for (const row of rows) {
    const json = JSON.stringify(row);
    if (size + json.length > MAX_CHUNK) flush();
    chunk.push(json);
    size += json.length + 1;
  }
  flush();
  const inserts = statements.length;
  for (const l of links) statements.push(db.prepare(LINK).bind(app, l.from, l.to));
  if (!statements.length) return 0;
  const results = await db.batch(statements);
  return results.slice(0, inserts).reduce((n, r) => n + (r.meta.changes ?? 0), 0);
}
