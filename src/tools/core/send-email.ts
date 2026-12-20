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
  delivery,
  to: z.array(emailAddress).min(1).max(100),
  cc: z.array(emailAddress).max(100).optional(),
  bcc: z.array(emailAddress).max(100).optional(),
  subject: z.string().min(1).max(255),
  body: z.string().min(1).max(1_000_000).describe(HTML_BODY_NOTE),
  body_type: bodyType,
  importance: z.enum(['low', 'normal', 'high']).optional(),
  request_read_receipt: z.boolean().default(false),
  attachments: z.array(attachmentInput).max(20).optional(),
});

export const sendEmailTool: ToolDefinition = {
  name: 'send_email',
  title: 'Send or draft an email',
  description:
    'Compose a new email and either save it as a draft or send it immediately. ' +
    'delivery="draft" is safe and reviewable in OWA; delivery="send" delivers now and cannot be undone. ' +
    'Prefer draft unless the user explicitly asked to send.',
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
      kind: 'new',
      delivery: args.delivery,
      to: args.to,
      cc: args.cc,
      bcc: args.bcc,
      subject: args.subject,
      body: args.body,
      bodyType: args.body_type,
      importance: args.importance,
      requestReadReceipt: args.request_read_receipt,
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
