import { z } from 'zod';
import type { ComposeAttachment } from '../../engine/mail-engine.js';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const emailAddress = z
  .string()
  .trim()
  .min(3)
  .max(320)
  .refine((value) => EMAIL_PATTERN.test(value), { message: '非法邮箱地址' });

export const delivery = z
  .enum(['draft', 'send'])
  .describe(
    'draft=保存到草稿箱；send=立即投递（不可撤销）。send 前先向用户复述收件人、主题与附件数量并确认；用户未明确要求发送时使用 draft',
  );

export const bodyType = z.enum(['html', 'text']).default('html');

export { HTML_BODY_NOTE } from '../../security/html.js';

export const attachmentInput = z
  .object({
    path: z.string().min(1).optional().describe('服务器本地文件路径（stdio 部署推荐）'),
    content_base64: z.string().min(1).optional().describe('文件内容的 base64（远程部署使用）'),
    filename: z.string().min(1).max(255).optional().describe('展示文件名，缺省取 basename'),
    content_type: z.string().min(1).max(255).optional().describe('MIME 类型，缺省按扩展名推断'),
  })
  .refine((value) => Boolean(value.path) !== Boolean(value.content_base64), {
    message: 'path 与 content_base64 必须二选一',
  });

export const attachmentMeta = z.object({
  attachment_id: z.string(),
  name: z.string(),
  size_bytes: z.number(),
  content_type: z.string(),
});

export const addressDto = z.object({ name: z.string(), email: z.string() });

export const composeResultSchema = z.object({
  delivery: z.string(),
  subject: z.string(),
  draft_id: z.string().optional(),
  sent: z.boolean().optional(),
  message_id: z.string().optional(),
  to: z.array(z.string()),
  cc: z.array(z.string()),
  bcc: z.array(z.string()),
  attachments: z.array(attachmentMeta),
  saved_at: z.string().optional(),
  sent_at: z.string().optional(),
  reply_to: z.string().optional(),
  original_subject: z.string().optional(),
});

export const failureSchema = z.object({
  message_id: z.string(),
  code: z.string(),
  message: z.string(),
});

export function toComposeAttachments(
  inputs:
    | Array<{
        path?: string;
        content_base64?: string;
        filename?: string;
        content_type?: string;
      }>
    | undefined,
): ComposeAttachment[] {
  return (inputs ?? []).map((input) => ({
    path: input.path,
    contentBase64: input.content_base64,
    filename: input.filename,
    contentType: input.content_type,
  }));
}
