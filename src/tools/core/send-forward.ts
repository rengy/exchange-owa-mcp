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
    .describe('要转发的邮件 message_id（从 list_emails/get_email 原样获取，不要构造）'),
  delivery,
  to: z.array(emailAddress).min(1).max(100),
  cc: z.array(emailAddress).max(100).optional(),
  bcc: z.array(emailAddress).max(100).optional(),
  body: z.string().max(1_000_000).default('').describe(HTML_BODY_NOTE),
  body_type: bodyType,
  attachments: z.array(attachmentInput).max(20).optional(),
});

export const sendForwardTool: ToolDefinition = {
  name: 'send_forward',
  title: 'Forward or draft a forward',
  description:
    'Forward an email to new recipients and either save it as a draft or send it now. ' +
    'Exchange keeps the original attachments and adds the forwarded message body automatically. ' +
    'delivery="send" is irreversible.',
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
      kind: 'forward',
      delivery: args.delivery,
      referenceId: args.message_id,
      to: args.to,
      cc: args.cc,
      bcc: args.bcc,
      body: args.body,
      bodyType: args.body_type,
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
