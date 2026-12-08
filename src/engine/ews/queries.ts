import { ExchangeError } from '../errors.js';
import type {
  EmailDetail,
  EmailSummary,
  FindEmailsQuery,
  FindEmailsResult,
  GetEmailOptions,
  Importance,
} from '../mail-engine.js';
import { withEwsTimeout } from './connection.js';
import { mapEwsError } from './errors.js';
import { folderDisplayName, resolveFolder } from './folders.js';
import { mapBody, mapDetail, mapSummary } from './mappers.js';
import type { EwsMessage, EwsModule, EwsService } from './types.js';

const IMPORTANCE_VALUE: Record<Importance, string> = { low: 'Low', normal: 'Normal', high: 'High' };

function parseDate(value: string, endOfDay: boolean): Date {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ExchangeError(
      'INVALID_ARGUMENT',
      `无法解析日期：${value}`,
      '使用 YYYY-MM-DD 或 RFC 3339（如 2026-12-08T09:00:00+08:00）',
    );
  }
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    date.setHours(23, 59, 59, 999);
  }
  return date;
}

function buildFilter(ews: EwsModule, query: FindEmailsQuery): unknown {
  const S = ews.EmailMessageSchema;
  const filters: unknown[] = [];

  if (query.startDate) {
    filters.push(
      new ews.SearchFilter.IsGreaterThanOrEqualTo(
        S.DateTimeReceived,
        new ews.DateTime(parseDate(query.startDate, false)),
      ),
    );
  }
  if (query.endDate) {
    filters.push(
      new ews.SearchFilter.IsLessThanOrEqualTo(
        S.DateTimeReceived,
        new ews.DateTime(parseDate(query.endDate, true)),
      ),
    );
  }
  if (query.unreadOnly) {
    filters.push(new ews.SearchFilter.IsEqualTo(S.IsRead, false));
  }
  if (query.hasAttachments !== undefined) {
    filters.push(new ews.SearchFilter.IsEqualTo(S.HasAttachments, query.hasAttachments));
  }
  if (query.importance) {
    filters.push(new ews.SearchFilter.IsEqualTo(S.Importance, IMPORTANCE_VALUE[query.importance]));
  }
  if (query.senders && query.senders.length > 0) {
    const senderFilters = query.senders.map(
      (sender) => new ews.SearchFilter.IsEqualTo(S.From, new ews.EmailAddress(sender)),
    );
    filters.push(
      senderFilters.length === 1
        ? senderFilters[0]
        : new ews.SearchFilter.SearchFilterCollection(ews.LogicalOperator.Or, senderFilters),
    );
  }
  if (query.subjectContains && query.subjectContains.length > 0) {
    const subjectFilters = query.subjectContains.map(
      (keyword) => new ews.SearchFilter.ContainsSubstring(S.Subject, keyword),
    );
    filters.push(
      subjectFilters.length === 1
        ? subjectFilters[0]
        : new ews.SearchFilter.SearchFilterCollection(ews.LogicalOperator.Or, subjectFilters),
    );
  }

  if (filters.length === 0) return undefined;
  if (filters.length === 1) return filters[0];
  return new ews.SearchFilter.SearchFilterCollection(ews.LogicalOperator.And, filters);
}

function sortSummaries(items: EmailSummary[], order: FindEmailsQuery['sort']): void {
  items.sort((left, right) => {
    const a = Date.parse(left.receivedAt) || 0;
    const b = Date.parse(right.receivedAt) || 0;
    return order === 'received_asc' ? a - b : b - a;
  });
}

async function attachPreviews(
  ews: EwsModule,
  service: EwsService,
  items: EmailSummary[],
  timeoutMs: number,
  previewChars: number,
): Promise<void> {
  const propertySet = new ews.PropertySet(ews.BasePropertySet.IdOnly, [
    ews.ItemSchema.TextBody,
    ews.ItemSchema.Body,
  ]);
  for (const item of items) {
    try {
      const message = await withEwsTimeout(
        ews.EmailMessage.Bind(service, new ews.ItemId(item.messageId), propertySet),
        timeoutMs,
        '读取预览超时',
      );
      item.preview = mapBody(message, 'text', previewChars).text ?? '';
    } catch {
      // preview is best-effort
    }
  }
}

export async function findEmails(
  ews: EwsModule,
  service: EwsService,
  query: FindEmailsQuery,
  timeoutMs: number,
): Promise<FindEmailsResult> {
  const emails: EmailSummary[] = [];
  let total = 0;
  let hasMore = false;
  const folders: string[] = [];

  for (const folderPath of query.folders) {
    const folderId = await resolveFolder(ews, service, folderPath);
    folders.push(folderDisplayName(folderPath));

    const view = new ews.ItemView(query.pageSize, (query.page - 1) * query.pageSize);
    view.OrderBy.Add(
      ews.EmailMessageSchema.DateTimeReceived,
      query.sort === 'received_asc' ? ews.SortDirection.Ascending : ews.SortDirection.Descending,
    );

    const filter = query.query ? undefined : buildFilter(ews, query);
    const request = query.query
      ? service.FindItems(folderId, query.query, view)
      : filter
        ? service.FindItems(folderId, filter, view)
        : service.FindItems(folderId, view);

    let result: { TotalCount: number; MoreAvailable: boolean; Items: EwsMessage[] };
    try {
      result = await withEwsTimeout(request, timeoutMs, `拉取 ${folderPath} 超时`);
    } catch (error) {
      throw mapEwsError(error);
    }

    total += result.TotalCount ?? 0;
    hasMore = hasMore || Boolean(result.MoreAvailable);
    for (const item of result.Items ?? []) {
      emails.push(mapSummary(item, folderDisplayName(folderPath)));
    }
  }

  sortSummaries(emails, query.sort);
  if (query.includePreview && emails.length > 0) {
    await attachPreviews(ews, service, emails, timeoutMs, query.previewChars ?? 120);
  }

  return { emails, total, hasMore, folders };
}

function buildDetailPropertySet(ews: EwsModule): unknown {
  const S = ews.EmailMessageSchema;
  const I = ews.ItemSchema;
  const properties = [
    S.Subject,
    S.Sender,
    S.ToRecipients,
    S.CcRecipients,
    S.BccRecipients,
    S.IsRead,
    I.Body,
    I.TextBody,
    I.Attachments,
    I.DateTimeReceived,
    I.DateTimeSent,
    I.Size,
    I.HasAttachments,
    I.Importance,
    I.ConversationId,
    I.InternetMessageHeaders,
  ].filter(Boolean);
  return new ews.PropertySet(ews.BasePropertySet.IdOnly, properties);
}

export async function getEmail(
  ews: EwsModule,
  service: EwsService,
  messageId: string,
  options: GetEmailOptions,
  timeoutMs: number,
  folderHint = '',
): Promise<EmailDetail> {
  let message: EwsMessage;
  const propertySet = buildDetailPropertySet(ews);
  const bind = () =>
    withEwsTimeout(
      ews.EmailMessage.Bind(service, new ews.ItemId(messageId), propertySet),
      timeoutMs,
      '获取邮件详情超时',
    );
  try {
    message = await bind();
  } catch (error) {
    const mapped = mapEwsError(error);
    if (mapped.code !== 'NOT_FOUND') throw mapped;
    // A just-sent item may not be readable through its Sent copy for a few hundred ms.
    await new Promise((resolve) => setTimeout(resolve, 500));
    try {
      message = await bind();
    } catch (retryError) {
      throw mapEwsError(retryError);
    }
  }
  return mapDetail(message, folderHint, options);
}
