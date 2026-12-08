import { ExchangeError } from '../errors.js';
import type { AttachmentMeta, ComposeRequest, ComposeResult } from '../mail-engine.js';
import { withEwsTimeout } from './connection.js';
import { mapEwsError } from './errors.js';
import { mapAddressCollection, safeGet } from './mappers.js';
import type { EwsAddressCollection, EwsMessage, EwsModule, EwsService } from './types.js';

/**
 * `ews-javascript-api@0.15.3` writes MessageBody text into the SOAP envelope without
 * XML-escaping it, so a body containing `<p>` becomes a child element and Exchange drops it.
 * Escaping here makes the wire payload valid; the server stores the original HTML/text.
 */
export function escapeXmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function fillAddresses(collection: EwsAddressCollection, values?: string[]): void {
  collection.Clear();
  for (const value of values ?? []) {
    if (value) collection.Add(value);
  }
}

function addressList(collection: EwsAddressCollection | null | undefined): string[] {
  return mapAddressCollection(collection ?? null)
    .map((address) => address.email)
    .filter(Boolean);
}

function attachmentMeta(request: ComposeRequest): AttachmentMeta[] {
  return (request.attachments ?? []).map((input) => ({
    attachmentId: '',
    name: input.filename ?? 'attachment',
    sizeBytes: input.sizeBytes ?? 0,
    contentType: input.contentType ?? '',
  }));
}

function addAttachments(message: EwsMessage, request: ComposeRequest): void {
  for (const input of request.attachments ?? []) {
    const content = input.contentBase64 ?? '';
    const attachment = message.Attachments.AddFileAttachment(input.filename ?? 'attachment', content);
    if (input.contentType) attachment.ContentType = input.contentType;
  }
}

function applyImportance(ews: EwsModule, message: EwsMessage, request: ComposeRequest): void {
  if (!request.importance) return;
  const value = {
    low: ews.Importance.Low,
    normal: ews.Importance.Normal,
    high: ews.Importance.High,
  }[request.importance];
  if (value !== undefined) message.Importance = value;
}

function bindSaved(ews: EwsModule, service: EwsService, id: string, timeoutMs: number): Promise<EwsMessage> {
  return withEwsTimeout(
    ews.EmailMessage.Bind(service, new ews.ItemId(id), ews.PropertySet.FirstClassProperties),
    timeoutMs,
    '读取已保存草稿超时',
  );
}

export async function findSentMessageId(
  ews: EwsModule,
  service: EwsService,
  subject: string,
  timeoutMs: number,
): Promise<string> {
  if (!subject) return '';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const view = new ews.ItemView(1);
      view.OrderBy.Add(ews.EmailMessageSchema.DateTimeSent, ews.SortDirection.Descending);
      const result = await withEwsTimeout(
        service.FindItems(
          ews.WellKnownFolderName.SentItems,
          new ews.SearchFilter.IsEqualTo(ews.EmailMessageSchema.Subject, subject),
          view,
        ),
        timeoutMs,
        '查询已发送邮件超时',
      );
      const id = result.Items[0]?.Id?.UniqueId ?? '';
      if (id) return id;
    } catch {
      // retry below
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return '';
}

async function composeNew(
  ews: EwsModule,
  service: EwsService,
  request: ComposeRequest,
  timeoutMs: number,
): Promise<ComposeResult> {
  const message = new ews.EmailMessage(service);
  message.Subject = request.subject ?? '';
  fillAddresses(message.ToRecipients, request.to);
  fillAddresses(message.CcRecipients, request.cc);
  fillAddresses(message.BccRecipients, request.bcc);
  message.Body = new ews.MessageBody(
    request.bodyType === 'text' ? ews.BodyType.Text : ews.BodyType.HTML,
    escapeXmlText(request.body ?? ''),
  );
  applyImportance(ews, message, request);
  if (request.requestReadReceipt) {
    message.IsReadReceiptRequested = true;
  }
  addAttachments(message, request);

  const to = addressList(safeGet(() => message.ToRecipients, null));
  const cc = addressList(safeGet(() => message.CcRecipients, null));
  const bcc = addressList(safeGet(() => message.BccRecipients, null));

  if (request.delivery === 'draft') {
    await withEwsTimeout(message.Save(ews.WellKnownFolderName.Drafts), timeoutMs, '保存草稿超时');
    return {
      delivery: 'draft',
      subject: message.Subject,
      draftId: safeGet(() => message.Id?.UniqueId ?? '', ''),
      to,
      cc,
      bcc,
      attachments: attachmentMeta(request),
      savedAt: new Date().toISOString(),
    };
  }

  await withEwsTimeout(message.SendAndSaveCopy(), timeoutMs, '发送超时');
  let messageId = safeGet(() => message.Id?.UniqueId ?? '', '');
  if (!messageId) {
    // The Sent copy can get its final ItemId only after transport commits.
    await new Promise((resolve) => setTimeout(resolve, 800));
    messageId = await findSentMessageId(ews, service, message.Subject, timeoutMs);
  }
  return {
    delivery: 'send',
    subject: message.Subject,
    sent: true,
    messageId,
    to,
    cc,
    bcc,
    attachments: attachmentMeta(request),
    sentAt: new Date().toISOString(),
  };
}

async function composeResponse(
  ews: EwsModule,
  service: EwsService,
  request: ComposeRequest,
  timeoutMs: number,
  selfEmail: string,
): Promise<ComposeResult> {
  let original: EwsMessage;
  try {
    original = await withEwsTimeout(
      ews.EmailMessage.Bind(
        service,
        new ews.ItemId(request.referenceId ?? ''),
        ews.PropertySet.FirstClassProperties,
      ),
      timeoutMs,
      '读取被引用邮件超时',
    );
  } catch (error) {
    throw mapEwsError(error);
  }

  const originalSubject = safeGet(() => original.Subject ?? '', '');
  const response =
    request.kind === 'reply' ? original.CreateReply(Boolean(request.replyAll)) : original.CreateForward();

  if (request.kind === 'forward') {
    fillAddresses(response.ToRecipients, request.to);
    fillAddresses(response.CcRecipients, request.cc);
    fillAddresses(response.BccRecipients, request.bcc);
  } else if (!request.replyAll) {
    // Match the skill: a plain reply goes to the original sender, plus additional recipients.
    const sender = safeGet(() => original.Sender?.Address ?? '', '');
    const recipients = [sender, ...(request.additionalTo ?? [])].filter(Boolean);
    if (recipients.length > 0) fillAddresses(response.ToRecipients, recipients);
  } else {
    // Match exchangelib's create_reply_all(): drop self from the original recipients, add the
    // author, then append additional recipients (duplicates allowed, exactly like the skill).
    const me = selfEmail.toLowerCase();
    const readAddresses = (collection: EwsAddressCollection | null | undefined): string[] => {
      const result: string[] = [];
      const count = safeGet(() => collection?.Count ?? 0, 0);
      for (let index = 0; index < count; index += 1) {
        const address = safeGet(() => collection?._getItem(index)?.Address ?? '', '');
        if (address) result.push(address);
      }
      return result;
    };
    const uniqueWithoutSelf = (values: string[]): string[] => {
      const seen = new Set<string>();
      const result: string[] = [];
      for (const value of values) {
        const key = value.toLowerCase();
        if (!key || key === me || seen.has(key)) continue;
        seen.add(key);
        result.push(value);
      }
      return result;
    };
    const to = uniqueWithoutSelf(readAddresses(safeGet(() => original.ToRecipients, null)));
    const author = safeGet(() => original.Sender?.Address ?? original.From?.Address ?? '', '');
    if (author && !to.some((address) => address.toLowerCase() === author.toLowerCase())) {
      to.push(author);
    }
    const cc = uniqueWithoutSelf(readAddresses(safeGet(() => original.CcRecipients, null)));
    const bcc = uniqueWithoutSelf(readAddresses(safeGet(() => original.BccRecipients, null)));
    for (const address of request.additionalTo ?? []) {
      if (address) to.push(address);
    }
    fillAddresses(response.ToRecipients, to);
    fillAddresses(response.CcRecipients, cc);
    fillAddresses(response.BccRecipients, bcc);
  }

  // EWS CreateReply/CreateForward puts the user text in NewBodyContent (BodyPrefix) and the
  // server appends the original quote. Setting Body instead silently drops the quote.
  const prefix = request.kind === 'reply' ? 'Re: ' : 'Fw: ';
  response.Subject = `${prefix}${originalSubject}`;
  const isText = request.bodyType === 'text';
  const trimmed = (request.body ?? '').replace(/\s+$/, '');
  const prefixedBody = isText ? `${trimmed}\n` : `${trimmed}<br>`;
  response.BodyPrefix = new ews.MessageBody(
    isText ? ews.BodyType.Text : ews.BodyType.HTML,
    escapeXmlText(prefixedBody),
  );
  applyImportance(ews, response, request);

  const saved = await withEwsTimeout(
    response.Save(ews.WellKnownFolderName.Drafts),
    timeoutMs,
    '保存草稿超时',
  );
  const savedId = safeGet(() => (saved as EwsMessage | undefined)?.Id?.UniqueId ?? '', '');
  if (!savedId) {
    throw new ExchangeError('UPSTREAM_ERROR', '回复/转发保存后未返回草稿 id');
  }

  const draft = await bindSaved(ews, service, savedId, timeoutMs);
  if (request.attachments && request.attachments.length > 0) {
    addAttachments(draft, request);
    await withEwsTimeout(draft.Update(), timeoutMs, '更新草稿超时');
  }

  const to = addressList(safeGet(() => draft.ToRecipients, null));
  const cc = addressList(safeGet(() => draft.CcRecipients, null));
  const bcc = addressList(safeGet(() => draft.BccRecipients, null));
  const subject = safeGet(() => draft.Subject ?? originalSubject, originalSubject);

  if (request.delivery === 'draft') {
    return {
      delivery: 'draft',
      subject,
      draftId: savedId,
      to,
      cc,
      bcc,
      attachments: attachmentMeta(request),
      savedAt: new Date().toISOString(),
      replyTo: request.referenceId,
      originalSubject,
    };
  }

  await withEwsTimeout(draft.SendAndSaveCopy(), timeoutMs, '发送超时');
  // After Send the draft moves to Sent Items and its old ItemId becomes invalid.
  await new Promise((resolve) => setTimeout(resolve, 800));
  const messageId = await findSentMessageId(ews, service, subject, timeoutMs);
  return {
    delivery: 'send',
    subject,
    sent: true,
    messageId,
    to,
    cc,
    bcc,
    attachments: attachmentMeta(request),
    sentAt: new Date().toISOString(),
    replyTo: request.referenceId,
    originalSubject,
  };
}

export async function compose(
  ews: EwsModule,
  service: EwsService,
  request: ComposeRequest,
  timeoutMs: number,
  selfEmail: string,
): Promise<ComposeResult> {
  try {
    return request.kind === 'new'
      ? await composeNew(ews, service, request, timeoutMs)
      : await composeResponse(ews, service, request, timeoutMs, selfEmail);
  } catch (error) {
    throw mapEwsError(error);
  }
}
