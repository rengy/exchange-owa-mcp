import { z } from 'zod';
import { VERSION } from '../../infra/version.js';
import { selectTools } from '../registry.js';
import { ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({});

const outputSchema = z.object({
  email: z.string(),
  server_host: z.string(),
  auth_type: z.string(),
  tls_mode: z.string(),
  mode: z.string(),
  toolsets: z.array(z.string()),
  registered_tools: z.number(),
  transport: z.string(),
  timezone: z.string(),
  version: z.string(),
});

export const getAccountInfoTool: ToolDefinition = {
  name: 'get_account_info',
  title: 'Get account info',
  description:
    'Return the configured mailbox, server host, auth type, TLS mode, active mode/toolsets and server version. ' +
    'Read-only and local: it does not contact Exchange. Use it to explain why a tool is missing.',
  toolset: 'discovery',
  minMode: 'read-only',
  inputSchema,
  outputSchema,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  async handler(_args, ctx) {
    const config = ctx.config;
    const registered = selectTools(config);
    const serverHost = config.ews.serverUrl ? new URL(config.ews.serverUrl).host : '';
    return ok(
      `当前账号 ${config.ews.email || '(未配置)'}（${serverHost || '未配置服务器'}），` +
        `模式 ${config.tools.mode}，注册 ${registered.length} 个工具。`,
      {
        email: config.ews.email,
        server_host: serverHost,
        auth_type: config.ews.authType,
        tls_mode: config.ews.tlsMode,
        mode: config.tools.mode,
        toolsets: config.tools.toolsets,
        registered_tools: registered.length,
        transport: config.transport,
        timezone: config.timezone,
        version: VERSION,
      },
    );
  },
};
