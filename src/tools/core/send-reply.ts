import { z } from 'zod';
import { composeToStructured, composeToText } from '../shared/email-dto.js';
import { ok } from '../shared/result.js';
import {
  attachmentInput,
  bodyType,
  composeResultSchema,
  delivery,
  emailAddress,
  HTML_BODY_NOTE,
} from '../shared/schemas.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  message_id: z
    .string()
    .min(10)
    .describe('要回复的邮件 message_id（从 list_emails/get_email 原样获取，不要构造）'),
  delivery,
  body: z.string().min(1).max(1_000_000).describe(HTML_BODY_NOTE),
  body_type: bodyType,
  reply_all: z.boolean().default(false),
  additional_to: z.array(emailAddress).max(50).optional(),
  attachments: z.array(attachmentInput).max(20).optional(),
});

export const sendReplyTool: ToolDefinition = {
  name: 'send_reply',
  title: 'Reply or draft a reply',
  description:
    'Reply to an email (optionally reply-all) and either save the reply as a draft or send it now. ' +
    'Exchange adds the original quote automatically. delivery="send" is irreversible.',
  toolset: 'core',
  minMode: 'standard',
  inputSchema,
  outputSchema: composeResultSchema,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  async handler(args, ctx) {
    const result = await ctx.mail.compose({
      kind: 'reply',
      delivery: args.delivery,
      referenceId: args.message_id,
      body: args.body,
      bodyType: args.body_type,
      replyAll: args.reply_all,
      additionalTo: args.additional_to,
      attachments: (args.attachments ?? []).map((attachment: Record<string, unknown>) => ({
        path: attachment.path as string | undefined,
        contentBase64: attachment.content_base64 as string | undefined,
        filename: attachment.filename as string | undefined,
        contentType: attachment.content_type as string | undefined,
      })),
    });
    return ok(composeToText(result), composeToStructured(result));
  },
};
