import { z } from 'zod';
import { ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  draft_id: z.string().min(10).describe('从 send_email(delivery="draft") 返回的 draft_id，原样传入'),
});

const outputSchema = z.object({
  sent: z.boolean(),
  message_id: z.string(),
  sent_at: z.string(),
});

export const sendDraftTool: ToolDefinition = {
  name: 'send_draft',
  title: 'Send an existing draft',
  description:
    'Send a draft that the user has already reviewed in OWA. Irreversible. ' +
    'Use only after the user explicitly confirms sending this draft.',
  toolset: 'core',
  minMode: 'standard',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.sendDraft(args.draft_id);
    return ok('草稿已发送。', {
      sent: true,
      message_id: result.messageId,
      sent_at: result.sentAt,
    });
  },
};
