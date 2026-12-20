import { z } from 'zod';
import { summaryToStructured } from '../shared/email-dto.js';
import { ok } from '../shared/result.js';
import { emailAddress } from '../shared/schemas.js';
import { formatEmailList } from '../shared/text-format.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z
  .object({
    folders: z
      .array(z.string().min(1))
      .min(1)
      .max(10)
      .default(['inbox'])
      .describe('文件夹；支持 inbox/sent/drafts/deleted/junk/outbox 别名或 /Inbox/... 路径'),
    start_date: z.string().min(10).optional().describe('起始时间（YYYY-MM-DD 按服务时区，或 RFC 3339）'),
    end_date: z
      .string()
      .min(10)
      .optional()
      .describe('结束时间（含当日；YYYY-MM-DD 按服务时区，或 RFC 3339）'),
    senders: z.array(emailAddress).min(1).optional().describe('发件人邮箱，OR 关系'),
    subject_contains: z.array(z.string().min(1)).min(1).optional().describe('主题子串，OR 关系'),
    query: z.string().min(1).optional().describe('AQS 全文检索；不能与结构化过滤同时使用'),
    unread_only: z.boolean().optional(),
    has_attachments: z.boolean().optional(),
    importance: z.enum(['low', 'normal', 'high']).optional(),
    page: z.number().int().min(1).default(1),
    page_size: z.number().int().min(1).max(100).default(20),
    sort: z.enum(['received_desc', 'received_asc']).default('received_desc'),
    include_preview: z.boolean().default(false),
    preview_chars: z.number().int().min(20).max(500).default(120),
  })
  .refine(
    (value) =>
      !value.query ||
      (!value.senders &&
        !value.subject_contains &&
        value.unread_only === undefined &&
        value.has_attachments === undefined &&
        value.importance === undefined),
    { message: 'query 不能与 senders/subject_contains/unread_only/has_attachments/importance 同时使用' },
  );

const emailSummarySchema = z.object({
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
  preview: z.string().optional(),
});

const outputSchema = z.object({
  emails: z.array(emailSummarySchema),
  pagination: z.object({
    page: z.number(),
    page_size: z.number(),
    returned: z.number(),
    has_more: z.boolean(),
    total: z.number().optional(),
  }),
  folders_queried: z.array(z.string()),
  timezone: z.string(),
  untrusted_content: z.boolean(),
});

export const listEmailsTool: ToolDefinition = {
  name: 'list_emails',
  title: 'List emails',
  description:
    'List email summaries from one or more Exchange folders, filtered by date, sender, subject or AQS query. ' +
    'The list never contains full bodies; use get_email when you need the body or attachments. Read-only.',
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
    const result = await ctx.mail.list({
      folders: args.folders,
      startDate: args.start_date,
      endDate: args.end_date,
      senders: args.senders,
      subjectContains: args.subject_contains,
      query: args.query,
      unreadOnly: args.unread_only,
      hasAttachments: args.has_attachments,
      importance: args.importance,
      page: args.page,
      pageSize: args.page_size,
      sort: args.sort,
      includePreview: args.include_preview,
      previewChars: args.preview_chars,
    });

    const text = formatEmailList(result.emails, result.folders, args.page, result.hasMore, result.total);

    return ok(text, {
      emails: result.emails.map(summaryToStructured),
      pagination: {
        page: args.page,
        page_size: args.page_size,
        returned: result.emails.length,
        has_more: result.hasMore,
        ...(result.total !== undefined ? { total: result.total } : {}),
      },
      folders_queried: result.folders,
      timezone: ctx.config.timezone,
      untrusted_content: true,
    });
  },
};
