import { ExchangeError } from '../errors.js';
import type {
  DeleteEmailsResult,
  Importance,
  MarkEmailsRequest,
  MarkEmailsResult,
  MoveEmailsResult,
} from '../mail-engine.js';
import { withEwsTimeout } from './connection.js';
import { mapEwsError } from './errors.js';
import { ensureFolder } from './folders-admin.js';
import type { EwsMessage, EwsModule, EwsService } from './types.js';

interface Failure {
  messageId: string;
  code: string;
  message: string;
}

function failure(id: string, error: unknown): Failure {
  const mapped = mapEwsError(error);
  return { messageId: id, code: mapped.code, message: mapped.message };
}

async function bindMessage(
  ews: EwsModule,
  service: EwsService,
  id: string,
  timeoutMs: number,
): Promise<EwsMessage> {
  return withEwsTimeout(
    ews.EmailMessage.Bind(
      service,
      new ews.ItemId(id),
      new ews.PropertySet(ews.BasePropertySet.IdOnly, [
        ews.EmailMessageSchema.IsRead,
        ews.EmailMessageSchema.IsDraft,
        ews.ItemSchema.Flag,
        ews.ItemSchema.Importance,
      ]),
    ),
    timeoutMs,
    '读取邮件超时',
  );
}

export async function moveEmails(
  ews: EwsModule,
  service: EwsService,
  messageIds: string[],
  destination: string,
  createIfMissing: boolean,
  timeoutMs: number,
): Promise<MoveEmailsResult> {
  let folderId: unknown;
  try {
    folderId = createIfMissing
      ? await ensureFolder(ews, service, destination, timeoutMs)
      : await import('./folders.js').then((module) => module.resolveFolder(ews, service, destination));
  } catch (error) {
    throw mapEwsError(error);
  }

  let moved = 0;
  const failed: Failure[] = [];
  for (const id of messageIds) {
    try {
      const message = await bindMessage(ews, service, id, timeoutMs);
      await withEwsTimeout(message.Move(folderId), timeoutMs, '移动邮件超时');
      moved += 1;
    } catch (error) {
      failed.push(failure(id, error));
    }
  }
  return { moved, failed, destination };
}

export async function markEmails(
  ews: EwsModule,
  service: EwsService,
  request: MarkEmailsRequest,
  timeoutMs: number,
): Promise<MarkEmailsResult> {
  if (request.isRead === undefined && request.flag === undefined && request.importance === undefined) {
    throw new ExchangeError('INVALID_ARGUMENT', '至少指定 is_read、flag、importance 之一');
  }
  const flagStatus: Record<NonNullable<MarkEmailsRequest['flag']>, number> = {
    none: ews.ItemFlagStatus.NotFlagged ?? 0,
    flagged: ews.ItemFlagStatus.Flagged ?? 1,
    complete: ews.ItemFlagStatus.Complete ?? 2,
  };
  const importance: Record<Importance, number> = {
    low: ews.Importance.Low,
    normal: ews.Importance.Normal,
    high: ews.Importance.High,
  };

  let updated = 0;
  const failed: Failure[] = [];
  for (const id of request.messageIds) {
    try {
      const message = await bindMessage(ews, service, id, timeoutMs);
      if (request.isRead !== undefined) message.IsRead = request.isRead;
      if (request.flag !== undefined) {
        const flag = new ews.Flag();
        flag.FlagStatus = flagStatus[request.flag];
        message.Flag = flag;
      }
      if (request.importance !== undefined) {
        message.Importance = importance[request.importance];
      }
      await withEwsTimeout(message.Update(), timeoutMs, '更新标记超时');
      updated += 1;
    } catch (error) {
      failed.push(failure(id, error));
    }
  }
  return { updated, failed };
}

export async function deleteEmails(
  ews: EwsModule,
  service: EwsService,
  messageIds: string[],
  permanent: boolean,
  timeoutMs: number,
): Promise<DeleteEmailsResult> {
  const mode = permanent ? ews.DeleteMode.HardDelete : ews.DeleteMode.MoveToDeletedItems;
  let deleted = 0;
  const failed: Failure[] = [];
  for (const id of messageIds) {
    try {
      await withEwsTimeout(service.DeleteItem(new ews.ItemId(id), mode), timeoutMs, '删除邮件超时');
      deleted += 1;
    } catch (error) {
      failed.push(failure(id, error));
    }
  }
  return { deleted, permanent, failed };
}
