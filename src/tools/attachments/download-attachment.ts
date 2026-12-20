import { z } from 'zod';
import { ok } from '../shared/result.js';
import { formatDownloadAttachment } from '../shared/text-format.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z
  .object({
    message_id: z
      .string()
      .min(10)
      .describe('附件所属邮件的 message_id（从 list_emails/get_email 原样获取，不要构造）'),
    attachment_id: z.string().min(1).optional(),
    attachment_name: z.string().min(1).optional(),
    save_path: z.string().min(1).optional(),
    overwrite: z.boolean().default(false),
    return_base64: z.boolean().default(false),
  })
  .refine((value) => Boolean(value.attachment_id) !== Boolean(value.attachment_name), {
    message: 'attachment_id 与 attachment_name 必须二选一',
  });

const outputSchema = z.object({
  saved_path: z.string().optional(),
  name: z.string(),
  size_bytes: z.number(),
  content_type: z.string(),
  sha256: z.string(),
  content_base64: z.string().optional(),
});

export const downloadAttachmentTool: ToolDefinition = {
  name: 'download_attachment',
  title: 'Download attachment',
  description:
    'Download one attachment by attachment_id or attachment_name. By default it is saved under the configured ' +
    'download directory; return_base64=true returns content directly for files up to 5MB. Read-only on the mailbox.',
  toolset: 'attachments',
  minMode: 'read-only',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.downloadAttachment({
      messageId: args.message_id,
      attachmentId: args.attachment_id,
      attachmentName: args.attachment_name,
      savePath: args.save_path,
      overwrite: args.overwrite,
      returnBase64: args.return_base64,
    });
    const text = formatDownloadAttachment(result);
    return ok(text, {
      ...(result.savedPath ? { saved_path: result.savedPath } : {}),
      name: result.name,
      size_bytes: result.sizeBytes,
      content_type: result.contentType,
      sha256: result.sha256,
      ...(result.contentBase64 ? { content_base64: result.contentBase64 } : {}),
    });
  },
};
