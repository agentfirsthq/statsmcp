// MCP over Streamable HTTP at /mcp, guarded by the STATS_API_KEY bearer key.
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { HttpError } from '../lib';
import { type ToolCtx, tools } from './tools';

function buildServer(t: ToolCtx, version: string) {
  const server = new McpServer({ name: 'statsmcp', version });
  for (const tool of tools)
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.input,
        annotations: { readOnlyHint: !tool.write },
      },
      async (args: Record<string, unknown>) => {
        try {
          const data = await tool.run(args, t);
          return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
        } catch (e) {
          if (!(e instanceof HttpError)) throw e;
          return {
            content: [
              {
                type: 'text' as const,
                text: JSON.stringify({ error: e.name, message: e.message }),
              },
            ],
            isError: true,
          };
        }
      },
    );
  return server;
}

async function keyMatches(given: string, expected: string) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  return crypto.subtle.timingSafeEqual(a, b);
}

export async function handleMcp(req: Request, env: Env): Promise<Response> {
  if (!env.STATS_API_KEY)
    return Response.json(
      { error: 'not_configured', message: 'Set the STATS_API_KEY secret to use /mcp' },
      { status: 503 },
    );
  const token = req.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token || !(await keyMatches(token, env.STATS_API_KEY)))
    return Response.json(
      { error: 'invalid_token', message: 'Send Authorization: Bearer <STATS_API_KEY>' },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } },
    );
  const t: ToolCtx = { env, origin: new URL(req.url).origin };
  return createMcpHandler(() => buildServer(t, env.VERSION)).fetch(req);
}
