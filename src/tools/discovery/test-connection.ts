import { z } from 'zod';
import { ExchangeError } from '../../engine/errors.js';
import { probeEws } from '../../engine/ews/probe.js';
import { fail, ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  timeout_ms: z
    .number()
    .int()
    .min(1000)
    .max(60_000)
    .optional()
    .describe('覆盖默认超时（毫秒），范围 1000-60000'),
});

const outputSchema = z.object({
  ok: z.literal(true),
  latency_ms: z.number(),
  ews_version: z.string(),
  folders_probed: z.array(z.string()),
  tls: z.object({
    mode: z.string(),
    verify: z.boolean(),
    ca_source: z.string(),
    ca_count: z.number(),
  }),
});

export const testConnectionTool: ToolDefinition = {
  name: 'test_connection',
  title: 'Test Exchange connection',
  description:
    'Authenticate against the configured EWS endpoint and read one inbox folder. ' +
    'Use this to diagnose network, TLS or credential problems before calling other tools. Read-only.',
  toolset: 'discovery',
  minMode: 'read-only',
  inputSchema,
  outputSchema,
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  },
  async handler(args, ctx) {
    const timeoutMs = typeof args.timeout_ms === 'number' ? args.timeout_ms : ctx.config.timeoutMs;
    try {
      const result = await probeEws(ctx.config, timeoutMs);
      return ok(
        `连接成功：${result.latencyMs}ms（${result.ewsVersion}，TLS ${result.tls.mode}，` +
          `校验=${result.tls.verify}，CA=${result.tls.caSource}(${result.tls.caCount})）。`,
        {
          ok: true,
          latency_ms: result.latencyMs,
          ews_version: result.ewsVersion,
          folders_probed: result.foldersProbed,
          tls: {
            mode: result.tls.mode,
            verify: result.tls.verify,
            ca_source: result.tls.caSource,
            ca_count: result.tls.caCount,
          },
        },
      );
    } catch (error) {
      if (error instanceof ExchangeError) {
        return fail(error.code, error.message, error.hint, error.retryable);
      }
      const message = error instanceof Error ? error.message : String(error);
      return fail('UPSTREAM_ERROR', message, '设置 EWS_MCP_LOG_LEVEL=debug 查看细节', false);
    }
  },
};
