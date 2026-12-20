import { z } from 'zod';
import { ok } from '../shared/result.js';
import { attachmentInput, emailAddress, HTML_BODY_NOTE, toComposeAttachments } from '../shared/schemas.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  draft_id: z.string().min(10).describe('从 send_email(delivery="draft") 返回的 draft_id，原样传入'),
  to: z.array(emailAddress).max(100).optional(),
  cc: z.array(emailAddress).max(100).optional(),
  bcc: z.array(emailAddress).max(100).optional(),
  replace_recipients: z.boolean().default(false),
  subject: z.string().max(255).optional(),
  body: z.string().max(1_000_000).optional().describe(HTML_BODY_NOTE),
  body_type: z.enum(['html', 'text']).optional(),
  attachments_add: z.array(attachmentInput).max(20).optional(),
  attachments_remove: z.array(z.string().min(1)).max(20).optional(),
});

const outputSchema = z.object({
  updated: z.boolean(),
  draft_id: z.string(),
  changed_fields: z.array(z.string()),
});

export const updateDraftTool: ToolDefinition = {
  name: 'update_draft',
  title: 'Update a draft',
  description:
    'Modify an existing draft: recipients (append or replace), subject, body, and add/remove attachments. ' +
    'Only drafts can be updated; use send_draft when the user has reviewed it.',
  toolset: 'core',
  minMode: 'standard',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.updateDraft({
      draftId: args.draft_id,
      to: args.to,
      cc: args.cc,
      bcc: args.bcc,
      replaceRecipients: args.replace_recipients,
      subject: args.subject,
      body: args.body,
      bodyType: args.body_type,
      attachmentsAdd: toComposeAttachments(args.attachments_add),
      attachmentsRemove: args.attachments_remove,
    });
    return ok(`草稿已更新，字段：${result.changedFields.join(', ')}。`, {
      updated: true,
      draft_id: result.draftId,
      changed_fields: result.changedFields,
    });
  },
};
