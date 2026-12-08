import { z } from 'zod';
import { ok } from '../shared/result.js';
import { failureSchema } from '../shared/schemas.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  message_ids: z.array(z.string().min(10)).min(1).max(100),
  destination: z.string().min(1),
  create_if_missing: z.boolean().default(false),
});

const outputSchema = z.object({
  moved: z.number(),
  failed: z.array(failureSchema),
  destination: z.string(),
});

export const moveEmailsTool: ToolDefinition = {
  name: 'move_emails',
  title: 'Move emails',
  description:
    'Move up to 100 emails to a folder. Partial failures are reported per message. ' +
    'Set create_if_missing=true to create the destination path automatically.',
  toolset: 'mailbox',
  minMode: 'standard',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.moveEmails(args.message_ids, args.destination, args.create_if_missing);
    return ok(`已移动 ${result.moved} 封邮件到 ${result.destination}，失败 ${result.failed.length} 封。`, {
      moved: result.moved,
      failed: result.failed.map((item) => ({
        message_id: item.messageId,
        code: item.code,
        message: item.message,
      })),
      destination: result.destination,
    });
  },
};
