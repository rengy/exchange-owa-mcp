import type { ComposeResult, EmailDetail, EmailSummary } from '../../engine/mail-engine.js';

export function summaryToStructured(email: EmailSummary): Record<string, unknown> {
  return {
    message_id: email.messageId,
    subject: email.subject,
    sender: { name: email.sender.name, email: email.sender.email },
    received_at: email.receivedAt,
    sent_at: email.sentAt,
    size_bytes: email.sizeBytes,
    is_read: email.isRead,
    has_attachments: email.hasAttachments,
    importance: email.importance,
    folder: email.folder,
    ...(email.preview !== undefined ? { preview: email.preview } : {}),
  };
}

export function detailToStructured(email: EmailDetail): Record<string, unknown> {
  return {
    ...summaryToStructured(email),
    to: email.to.map((address) => ({ name: address.name, email: address.email })),
    cc: email.cc.map((address) => ({ name: address.name, email: address.email })),
    bcc: email.bcc.map((address) => ({ name: address.name, email: address.email })),
    ...(email.conversationId ? { conversation_id: email.conversationId } : {}),
    body: {
      ...(email.body.text !== undefined ? { text: email.body.text } : {}),
      ...(email.body.html !== undefined ? { html: email.body.html } : {}),
      truncated: email.body.truncated,
      chars: email.body.chars,
    },
    attachments: email.attachments.map((attachment) => ({
      attachment_id: attachment.attachmentId,
      name: attachment.name,
      size_bytes: attachment.sizeBytes,
      content_type: attachment.contentType,
    })),
    ...(email.internetMessageHeaders ? { internet_message_headers: email.internetMessageHeaders } : {}),
  };
}

export function composeToStructured(result: ComposeResult): Record<string, unknown> {
  return {
    delivery: result.delivery,
    subject: result.subject,
    ...(result.draftId ? { draft_id: result.draftId } : {}),
    ...(result.sent !== undefined ? { sent: result.sent } : {}),
    ...(result.messageId ? { message_id: result.messageId } : {}),
    to: result.to,
    cc: result.cc,
    bcc: result.bcc,
    attachments: result.attachments.map((attachment) => ({
      attachment_id: attachment.attachmentId,
      name: attachment.name,
      size_bytes: attachment.sizeBytes,
      content_type: attachment.contentType,
    })),
    ...(result.savedAt ? { saved_at: result.savedAt } : {}),
    ...(result.sentAt ? { sent_at: result.sentAt } : {}),
    ...(result.replyTo ? { reply_to: result.replyTo } : {}),
    ...(result.originalSubject !== undefined ? { original_subject: result.originalSubject } : {}),
  };
}

export function composeToText(result: ComposeResult): string {
  const target = result.subject ? `「${result.subject}」` : '';
  if (result.delivery === 'draft') {
    return `草稿已保存${target}，可在 OWA 审阅后再发送。`;
  }
  return `邮件已发送${target}，收件人 ${result.to.length} 个。`;
}
