import { z } from 'zod';
import { ok } from '../shared/result.js';
import { failureSchema } from '../shared/schemas.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z
  .object({
    message_ids: z.array(z.string().min(10)).min(1).max(100),
    is_read: z.boolean().optional(),
    flag: z.enum(['none', 'flagged', 'complete']).optional(),
    importance: z.enum(['low', 'normal', 'high']).optional(),
  })
  .refine(
    (value) => value.is_read !== undefined || value.flag !== undefined || value.importance !== undefined,
    { message: '至少指定 is_read、flag、importance 之一' },
  );

const outputSchema = z.object({
  updated: z.number(),
  failed: z.array(failureSchema),
});

export const markEmailsTool: ToolDefinition = {
  name: 'mark_emails',
  title: 'Mark emails',
  description:
    'Update read state, follow-up flag or importance on up to 100 emails. Partial failures are reported per message.',
  toolset: 'mailbox',
  minMode: 'standard',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.markEmails({
      messageIds: args.message_ids,
      isRead: args.is_read,
      flag: args.flag,
      importance: args.importance,
    });
    return ok(`已更新 ${result.updated} 封邮件，失败 ${result.failed.length} 封。`, {
      updated: result.updated,
      failed: result.failed.map((item) => ({
        message_id: item.messageId,
        code: item.code,
        message: item.message,
      })),
    });
  },
};
