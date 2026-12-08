import type { AppConfig } from '../config/schema.js';
import { ExchangeError } from '../engine/errors.js';
import type {
  ComposeRequest,
  ComposeResult,
  DeleteEmailsResult,
  DownloadAttachmentRequest,
  DownloadAttachmentResult,
  EmailDetail,
  FindEmailsQuery,
  FindEmailsResult,
  FolderMutationResult,
  GetEmailOptions,
  ListFoldersQuery,
  ListFoldersResult,
  MailEngine,
  MarkEmailsRequest,
  MarkEmailsResult,
  MoveEmailsResult,
  ResolveRecipientsResult,
  SendDraftResult,
  UpdateDraftRequest,
  UpdateDraftResult,
} from '../engine/mail-engine.js';
import { resolveAttachments } from '../security/attachments.js';
import { sanitizeEmailHtml } from '../security/html.js';

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function assertRecipients(recipients: string[], config: AppConfig): void {
  const seen = new Set<string>();
  for (const recipient of recipients) {
    if (!EMAIL_PATTERN.test(recipient)) {
      throw new ExchangeError('INVALID_ARGUMENT', `非法邮箱地址：${recipient}`);
    }
    seen.add(recipient.toLowerCase());
  }
  if (seen.size > config.send.maxRecipients) {
    throw new ExchangeError(
      'INVALID_ARGUMENT',
      `收件人数量超过上限 ${config.send.maxRecipients}`,
      '调小收件人列表，或调整 EWS_MCP_MAX_RECIPIENTS',
    );
  }
  const allowed = config.send.allowedRecipientDomains;
  if (allowed.length > 0) {
    const domains = new Set(allowed.map((domain) => domain.toLowerCase()));
    for (const recipient of seen) {
      const domain = recipient.split('@')[1] ?? '';
      if (!domains.has(domain)) {
        throw new ExchangeError(
          'RECIPIENT_DOMAIN_DENIED',
          `收件人域不在白名单内：${recipient}`,
          `允许的域：${allowed.join(', ')}`,
        );
      }
    }
  }
}

function assertBulkIds(messageIds: string[]): void {
  if (messageIds.length === 0 || messageIds.length > 100) {
    throw new ExchangeError('INVALID_ARGUMENT', 'message_ids 数量必须在 1–100 之间');
  }
}

export class MailService {
  constructor(
    private readonly config: AppConfig,
    private readonly engine: MailEngine,
  ) {}

  list(query: FindEmailsQuery): Promise<FindEmailsResult> {
    return this.engine.findEmails(query);
  }

  get(messageId: string, options: GetEmailOptions, folderHint?: string): Promise<EmailDetail> {
    return this.engine.getEmail(messageId, options, folderHint);
  }

  listFolders(query: ListFoldersQuery): Promise<ListFoldersResult> {
    return this.engine.listFolders(query);
  }

  resolveRecipients(names: string[]): Promise<ResolveRecipientsResult> {
    if (names.length === 0 || names.length > 20) {
      throw new ExchangeError('INVALID_ARGUMENT', 'names 数量必须在 1–20 之间');
    }
    return this.engine.resolveRecipients(names);
  }

  downloadAttachment(request: DownloadAttachmentRequest): Promise<DownloadAttachmentResult> {
    return this.engine.downloadAttachment(request);
  }

  async updateDraft(request: UpdateDraftRequest): Promise<UpdateDraftResult> {
    const recipients = [...(request.to ?? []), ...(request.cc ?? []), ...(request.bcc ?? [])];
    if (recipients.length > 0) assertRecipients(recipients, this.config);
    const attachmentsAdd =
      request.attachmentsAdd && request.attachmentsAdd.length > 0
        ? resolveAttachments(request.attachmentsAdd, this.config)
        : [];
    const body =
      request.body !== undefined && (request.bodyType ?? 'html') === 'html'
        ? sanitizeEmailHtml(request.body)
        : request.body;
    return this.engine.updateDraft({
      ...request,
      body,
      attachmentsAdd,
      attachmentsRemove: request.attachmentsRemove,
    });
  }

  sendDraft(draftId: string): Promise<SendDraftResult> {
    return this.engine.sendDraft(draftId);
  }

  createFolder(path: string): Promise<FolderMutationResult> {
    return this.engine.createFolder(path);
  }

  renameFolder(path: string, newName: string): Promise<FolderMutationResult> {
    return this.engine.renameFolder(path, newName);
  }

  deleteFolder(path: string, recursive: boolean): Promise<FolderMutationResult> {
    return this.engine.deleteFolder(path, recursive);
  }

  emptyFolder(path: string, includeSubfolders: boolean): Promise<FolderMutationResult> {
    return this.engine.emptyFolder(path, includeSubfolders);
  }

  moveEmails(messageIds: string[], destination: string, createIfMissing: boolean): Promise<MoveEmailsResult> {
    assertBulkIds(messageIds);
    return this.engine.moveEmails(messageIds, destination, createIfMissing);
  }

  markEmails(request: MarkEmailsRequest): Promise<MarkEmailsResult> {
    assertBulkIds(request.messageIds);
    return this.engine.markEmails(request);
  }

  deleteEmails(messageIds: string[], permanent: boolean): Promise<DeleteEmailsResult> {
    assertBulkIds(messageIds);
    return this.engine.deleteEmails(messageIds, permanent);
  }

  async compose(request: ComposeRequest): Promise<ComposeResult> {
    if (request.kind === 'new') {
      assertRecipients([...(request.to ?? []), ...(request.cc ?? []), ...(request.bcc ?? [])], this.config);
      if (!request.subject) {
        throw new ExchangeError('INVALID_ARGUMENT', '新邮件必须提供 subject');
      }
      if (request.body === undefined) {
        throw new ExchangeError('INVALID_ARGUMENT', '新邮件必须提供 body');
      }
    } else {
      if (!request.referenceId) {
        throw new ExchangeError('INVALID_ARGUMENT', '回复/转发必须提供 message_id');
      }
      if (request.kind === 'reply') {
        assertRecipients(request.additionalTo ?? [], this.config);
      } else {
        if (!request.to || request.to.length === 0) {
          throw new ExchangeError('INVALID_ARGUMENT', '转发必须提供 to');
        }
        assertRecipients([...request.to, ...(request.cc ?? []), ...(request.bcc ?? [])], this.config);
      }
    }

    const attachments =
      request.attachments && request.attachments.length > 0
        ? resolveAttachments(request.attachments, this.config)
        : [];

    const body =
      request.body !== undefined && (request.bodyType ?? 'html') === 'html'
        ? sanitizeEmailHtml(request.body)
        : request.body;

    return this.engine.compose({ ...request, body, attachments });
  }
}
