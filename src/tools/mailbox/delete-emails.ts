import { z } from 'zod';
import { ok } from '../shared/result.js';
import { failureSchema } from '../shared/schemas.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  message_ids: z.array(z.string().min(10)).min(1).max(100),
  permanent: z.boolean().default(false),
});

const outputSchema = z.object({
  deleted: z.number(),
  permanent: z.boolean(),
  failed: z.array(failureSchema),
});

export const deleteEmailsTool: ToolDefinition = {
  name: 'delete_emails',
  title: 'Delete emails',
  description:
    'Delete up to 100 emails. permanent=false moves them to Deleted Items; permanent=true is irreversible. ' +
    'Use only when the user explicitly asks to delete these emails; restate the message ids and permanence before calling.',
  toolset: 'core',
  minMode: 'full',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.deleteEmails(args.message_ids, args.permanent);
    return ok(
      `已删除 ${result.deleted} 封邮件（${result.permanent ? '永久' : '移至已删除'}），失败 ${result.failed.length} 封。`,
      {
        deleted: result.deleted,
        permanent: result.permanent,
        failed: result.failed.map((item) => ({
          message_id: item.messageId,
          code: item.code,
          message: item.message,
        })),
      },
    );
  },
};
