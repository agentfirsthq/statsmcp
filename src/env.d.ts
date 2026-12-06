/** Secrets live in `.dev.vars` locally and `wrangler secret put` in production, so `wrangler types` cannot see them. */
interface Env {
  /** Bearer key for /mcp. Without it /mcp answers 503. */
  STATS_API_KEY?: string;
}
