import { z } from 'zod';
import { ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  names: z.array(z.string().min(1).max(255)).min(1).max(20),
});

const outputSchema = z.object({
  results: z.array(
    z.object({
      input: z.string(),
      matches: z.array(z.object({ name: z.string(), email: z.string(), routing_type: z.string() })),
    }),
  ),
});

export const resolveRecipientsTool: ToolDefinition = {
  name: 'resolve_recipients',
  title: 'Resolve recipients',
  description:
    'Resolve display names, aliases or partial addresses against the Exchange directory. ' +
    'Use it before sending when the user gives a name instead of an email address. Read-only.',
  toolset: 'discovery',
  minMode: 'read-only',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.resolveRecipients(args.names);
    const matched = result.results.filter((item) => item.matches.length > 0).length;
    return ok(`解析 ${result.results.length} 个名称，${matched} 个有匹配。`, {
      results: result.results.map((item) => ({
        input: item.input,
        matches: item.matches.map((match) => ({
          name: match.name,
          email: match.email,
          routing_type: match.routingType,
        })),
      })),
    });
  },
};
