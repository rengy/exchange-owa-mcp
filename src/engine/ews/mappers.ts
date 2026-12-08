import { convert } from 'html-to-text';
import type {
  AttachmentMeta,
  BodyFormat,
  EmailAddressDto,
  EmailDetail,
  EmailSummary,
  Importance,
} from '../mail-engine.js';
import type { EwsAddress, EwsAttachment, EwsCollection, EwsMessage } from './types.js';

export function safeGet<T>(getter: () => T, fallback: T): T {
  try {
    return getter();
  } catch {
    return fallback;
  }
}

export function mapAddress(address: EwsAddress | null | undefined): EmailAddressDto {
  return {
    name: safeGet(() => address?.Name ?? '', ''),
    email: safeGet(() => address?.Address ?? '', ''),
  };
}

export function mapAddressCollection(
  collection: EwsCollection<EwsAddress> | EwsAddress[] | null | undefined,
): EmailAddressDto[] {
  if (!collection) return [];
  if (Array.isArray(collection)) return collection.map(mapAddress);
  const count = safeGet(() => collection.Count ?? 0, 0);
  const result: EmailAddressDto[] = [];
  for (let index = 0; index < count; index += 1) {
    const address = safeGet(() => collection._getItem(index), null as EwsAddress | null);
    if (address) result.push(mapAddress(address));
  }
  return result;
}

export function mapAttachment(attachment: EwsAttachment): AttachmentMeta {
  return {
    attachmentId: safeGet(() => {
      if (attachment.Id?.UniqueId) return attachment.Id.UniqueId;
      if (attachment.Id && typeof attachment.Id.ToString === 'function') return attachment.Id.ToString();
      return attachment.Id ? String(attachment.Id) : '';
    }, ''),
    name: safeGet(() => attachment.Name ?? '', ''),
    sizeBytes: safeGet(() => attachment.Size ?? 0, 0),
    contentType: safeGet(() => attachment.ContentType ?? '', ''),
  };
}

export function mapAttachments(
  collection: EwsCollection<EwsAttachment> | null | undefined,
): AttachmentMeta[] {
  if (!collection) return [];
  const count = safeGet(() => collection.Count ?? 0, 0);
  const result: AttachmentMeta[] = [];
  for (let index = 0; index < count; index += 1) {
    const attachment = safeGet(() => collection._getItem(index), null as EwsAttachment | null);
    if (attachment) result.push(mapAttachment(attachment));
  }
  return result;
}

export function mapImportance(value: number | undefined): Importance {
  if (value === 0) return 'low';
  if (value === 2) return 'high';
  return 'normal';
}

export function isoDate(value: { ToISOString(): string } | null | undefined): string {
  return safeGet(() => value?.ToISOString?.() ?? '', '');
}

export function mapSummary(item: EwsMessage, folder: string, preview?: string): EmailSummary {
  return {
    messageId: safeGet(() => item.Id?.UniqueId ?? '', ''),
    subject: safeGet(() => item.Subject ?? '', ''),
    sender: mapAddress(safeGet(() => item.Sender, null as EwsAddress | null)),
    receivedAt: isoDate(safeGet(() => item.DateTimeReceived, null)),
    sentAt: isoDate(safeGet(() => item.DateTimeSent, null)),
    sizeBytes: safeGet(() => item.Size ?? 0, 0),
    isRead: safeGet(() => item.IsRead ?? false, false),
    hasAttachments: safeGet(() => item.HasAttachments ?? false, false),
    importance: mapImportance(safeGet(() => item.Importance, 1)),
    folder,
    ...(preview !== undefined ? { preview } : {}),
  };
}

interface BodyResult {
  text?: string;
  html?: string;
  truncated: boolean;
  chars: number;
}

function truncate(value: string, max: number): { text: string; truncated: boolean } {
  if (value.length <= max) return { text: value, truncated: false };
  return { text: value.slice(0, max), truncated: true };
}

export function mapBody(item: EwsMessage, format: BodyFormat, maxChars: number): BodyResult {
  const html = safeGet(() => item.Body?.Text ?? '', '');
  let text = safeGet(() => item.TextBody?.Text ?? '', '');
  if (!text && html) {
    text = convert(html, { wordwrap: false });
  }

  const result: BodyResult = { truncated: false, chars: Math.max(text.length, html.length) };
  if (format === 'text' || format === 'both') {
    const cut = truncate(text, maxChars);
    result.text = cut.text;
    result.truncated = result.truncated || cut.truncated;
  }
  if (format === 'html' || format === 'both') {
    const cut = truncate(html, maxChars);
    result.html = cut.text;
    result.truncated = result.truncated || cut.truncated;
  }
  return result;
}

export function mapHeaders(
  collection: EwsCollection<{ name: string; value: string }> | null | undefined,
): Array<{ name: string; value: string }> {
  if (!collection) return [];
  const count = safeGet(() => collection.Count ?? 0, 0);
  const headers: Array<{ name: string; value: string }> = [];
  for (let index = 0; index < count; index += 1) {
    const header = safeGet(() => collection._getItem(index), null);
    if (header) headers.push({ name: header.name ?? '', value: header.value ?? '' });
  }
  return headers;
}

export function mapDetail(
  item: EwsMessage,
  folder: string,
  options: { bodyFormat: BodyFormat; maxBodyChars: number; includeHeaders: boolean },
): EmailDetail {
  const summary = mapSummary(item, folder);
  const conversationId = safeGet(
    () => item.ConversationId?.UniqueId ?? item.ConversationId?.ToString?.() ?? '',
    '',
  );
  return {
    ...summary,
    to: mapAddressCollection(safeGet(() => item.ToRecipients, null)),
    cc: mapAddressCollection(safeGet(() => item.CcRecipients, null)),
    bcc: mapAddressCollection(safeGet(() => item.BccRecipients, null)),
    ...(conversationId ? { conversationId } : {}),
    body: mapBody(item, options.bodyFormat, options.maxBodyChars),
    attachments: mapAttachments(safeGet(() => item.Attachments, null)),
    ...(options.includeHeaders
      ? { internetMessageHeaders: mapHeaders(safeGet(() => item.InternetMessageHeaders, null)) }
      : {}),
  };
}
