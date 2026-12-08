import { ExchangeError } from '../errors.js';
import type {
  ComposeAttachment,
  SendDraftResult,
  UpdateDraftRequest,
  UpdateDraftResult,
} from '../mail-engine.js';
import { withEwsTimeout } from './connection.js';
import { mapEwsError } from './errors.js';
import { safeGet } from './mappers.js';
import type { EwsAddressCollection, EwsMessage, EwsModule, EwsService } from './types.js';
import { escapeXmlText, findSentMessageId } from './writers.js';

async function bindDraft(
  ews: EwsModule,
  service: EwsService,
  draftId: string,
  timeoutMs: number,
): Promise<EwsMessage> {
  try {
    return await withEwsTimeout(
      ews.EmailMessage.Bind(service, new ews.ItemId(draftId), ews.PropertySet.FirstClassProperties),
      timeoutMs,
      '读取草稿超时',
    );
  } catch (error) {
    throw mapEwsError(error);
  }
}

function fill(collection: EwsAddressCollection, values: string[], replace: boolean): void {
  if (replace) collection.Clear();
  for (const value of values) {
    if (value) collection.Add(value);
  }
}

export async function updateDraft(
  ews: EwsModule,
  service: EwsService,
  request: UpdateDraftRequest,
  timeoutMs: number,
): Promise<UpdateDraftResult> {
  const draft = await bindDraft(ews, service, request.draftId, timeoutMs);
  const isDraft = safeGet(() => draft.IsDraft, undefined);
  if (isDraft === false) {
    throw new ExchangeError('INVALID_ARGUMENT', '目标邮件不是草稿', '先用 list_emails 确认 drafts 文件夹');
  }

  const changed: string[] = [];
  try {
    if (request.to || request.cc || request.bcc) {
      if (request.to) {
        fill(draft.ToRecipients, request.to, request.replaceRecipients);
        changed.push('to');
      }
      if (request.cc) {
        fill(draft.CcRecipients, request.cc, request.replaceRecipients);
        changed.push('cc');
      }
      if (request.bcc) {
        fill(draft.BccRecipients, request.bcc, request.replaceRecipients);
        changed.push('bcc');
      }
    }
    if (request.subject !== undefined) {
      draft.Subject = request.subject;
      changed.push('subject');
    }
    if (request.body !== undefined) {
      draft.Body = new ews.MessageBody(
        request.bodyType === 'text' ? ews.BodyType.Text : ews.BodyType.HTML,
        escapeXmlText(request.body),
      );
      changed.push('body');
    }
    if (request.attachmentsAdd && request.attachmentsAdd.length > 0) {
      for (const attachment of request.attachmentsAdd) {
        addAttachment(draft, attachment);
      }
      changed.push('attachments_add');
    }
    if (request.attachmentsRemove && request.attachmentsRemove.length > 0) {
      const removed = removeAttachments(draft, request.attachmentsRemove);
      if (removed > 0) changed.push('attachments_remove');
    }
    if (changed.length === 0) {
      throw new ExchangeError('INVALID_ARGUMENT', '没有需要修改的字段');
    }
    await withEwsTimeout(draft.Update(), timeoutMs, '更新草稿超时');
  } catch (error) {
    throw mapEwsError(error);
  }
  return { updated: true, draftId: request.draftId, changedFields: changed };
}

function addAttachment(draft: EwsMessage, attachment: ComposeAttachment): void {
  const file = draft.Attachments.AddFileAttachment(
    attachment.filename ?? 'attachment',
    attachment.contentBase64 ?? '',
  );
  if (attachment.contentType) file.ContentType = attachment.contentType;
}

function removeAttachments(draft: EwsMessage, targets: string[]): number {
  const wanted = new Set(targets);
  const matches: Array<ReturnType<EwsMessage['Attachments']['_getItem']>> = [];
  const count = draft.Attachments?.Count ?? 0;
  for (let index = 0; index < count; index += 1) {
    const attachment = draft.Attachments._getItem(index);
    if (!attachment) continue;
    let id = '';
    try {
      id = attachment.Id ? String(attachment.Id) : '';
    } catch {
      id = '';
    }
    const name = attachment.Name ?? '';
    if (wanted.has(id) || wanted.has(name)) matches.push(attachment);
  }
  for (const attachment of matches) draft.Attachments.Remove(attachment);
  return matches.length;
}

export async function sendDraft(
  ews: EwsModule,
  service: EwsService,
  draftId: string,
  timeoutMs: number,
): Promise<SendDraftResult> {
  const draft = await bindDraft(ews, service, draftId, timeoutMs);
  const isDraft = safeGet(() => draft.IsDraft, undefined);
  if (isDraft === false) {
    throw new ExchangeError('INVALID_ARGUMENT', '目标邮件不是草稿，不能再次发送');
  }
  const subject = safeGet(() => draft.Subject ?? '', '');
  try {
    await withEwsTimeout(draft.SendAndSaveCopy(), timeoutMs, '发送草稿超时');
  } catch (error) {
    throw mapEwsError(error);
  }
  await new Promise((resolve) => setTimeout(resolve, 800));
  const messageId = await findSentMessageId(ews, service, subject, timeoutMs);
  return { sent: true, messageId, sentAt: new Date().toISOString() };
}
