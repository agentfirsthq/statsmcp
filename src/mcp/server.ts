// MCP over Streamable HTTP at /mcp, guarded by the STATS_API_KEY bearer key.
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { refuse } from '../auth';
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

export async function handleMcp(req: Request, env: Env): Promise<Response> {
  const refused = await refuse(req, env);
  if (refused) return refused;
  const t: ToolCtx = { env, origin: new URL(req.url).origin };
  return createMcpHandler(() => buildServer(t, env.VERSION)).fetch(req);
}
