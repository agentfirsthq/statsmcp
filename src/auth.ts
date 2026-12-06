// The STATS_API_KEY bearer key guards everything that reads data: /mcp and /api.

async function keyMatches(given: string, expected: string) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

/** An error response when the request lacks the key, else null. */
export async function refuse(req: Request, env: Env): Promise<Response | null> {
  if (!env.STATS_API_KEY)
    return Response.json(
      { error: 'not_configured', message: 'Set the STATS_API_KEY secret' },
      { status: 503 },
    );
  const token = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token || !(await keyMatches(token, env.STATS_API_KEY)))
    return Response.json(
      { error: 'invalid_token', message: 'Send Authorization: Bearer <STATS_API_KEY>' },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } },
    );
  return null;
}
