import { z } from 'zod';
import { detailToStructured } from '../shared/email-dto.js';
import { ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  message_id: z.string().min(10).describe('list_emails 返回的 message_id'),
  body_format: z.enum(['text', 'html', 'both']).default('text'),
  max_body_chars: z.number().int().min(500).max(100_000).default(20_000),
  include_headers: z.boolean().default(false),
  folder: z.string().min(1).optional().describe('定位提示（可选）'),
});

const bodySchema = z.object({
  text: z.string().optional(),
  html: z.string().optional(),
  truncated: z.boolean(),
  chars: z.number(),
});

const outputSchema = z.object({
  message_id: z.string(),
  subject: z.string(),
  sender: z.object({ name: z.string(), email: z.string() }),
  received_at: z.string(),
  sent_at: z.string(),
  size_bytes: z.number(),
  is_read: z.boolean(),
  has_attachments: z.boolean(),
  importance: z.string(),
  folder: z.string(),
  to: z.array(z.object({ name: z.string(), email: z.string() })),
  cc: z.array(z.object({ name: z.string(), email: z.string() })),
  bcc: z.array(z.object({ name: z.string(), email: z.string() })),
  conversation_id: z.string().optional(),
  body: bodySchema,
  attachments: z.array(
    z.object({
      attachment_id: z.string(),
      name: z.string(),
      size_bytes: z.number(),
      content_type: z.string(),
    }),
  ),
  internet_message_headers: z.array(z.object({ name: z.string(), value: z.string() })).optional(),
  timezone: z.string(),
  untrusted_content: z.boolean(),
});

export const getEmailTool: ToolDefinition = {
  name: 'get_email',
  title: 'Get email',
  description:
    'Fetch one email by message_id, including recipients, body (text/html), attachment metadata and optionally ' +
    'internet headers. Bodies are truncated by max_body_chars. Read-only.',
  toolset: 'core',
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
    const detail = await ctx.mail.get(
      args.message_id,
      {
        bodyFormat: args.body_format,
        maxBodyChars: args.max_body_chars,
        includeHeaders: args.include_headers,
      },
      args.folder,
    );

    const bodyNote = detail.body.truncated ? '（正文已截断）' : '';
    const text = `邮件「${detail.subject}」，来自 ${detail.sender.email}，${detail.attachments.length} 个附件，正文 ${detail.body.chars} 字符${bodyNote}。`;

    return ok(text, {
      ...detailToStructured(detail),
      timezone: ctx.config.timezone,
      untrusted_content: true,
    });
  },
};
