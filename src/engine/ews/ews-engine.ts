import type { AppConfig } from '../../config/schema.js';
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
} from '../mail-engine.js';
import { deleteEmails, markEmails, moveEmails } from './bulk.js';
import { EwsConnection } from './connection.js';
import { downloadAttachment } from './downloads.js';
import { sendDraft, updateDraft } from './drafts-admin.js';
import { createFolder, deleteFolder, emptyFolder, listFolders, renameFolder } from './folders-admin.js';
import { findEmails, getEmail } from './queries.js';
import { resolveRecipients } from './recipients.js';
import { compose } from './writers.js';

export class EwsEngine implements MailEngine {
  private readonly connection: EwsConnection;

  constructor(private readonly config: AppConfig) {
    this.connection = new EwsConnection(config);
  }

  async findEmails(query: FindEmailsQuery): Promise<FindEmailsResult> {
    const { ews, service } = await this.connection.get();
    return findEmails(ews, service, query, this.config.timeoutMs);
  }

  async getEmail(messageId: string, options: GetEmailOptions, folderHint = ''): Promise<EmailDetail> {
    const { ews, service } = await this.connection.get();
    return getEmail(ews, service, messageId, options, this.config.timeoutMs, folderHint);
  }

  async compose(request: ComposeRequest): Promise<ComposeResult> {
    const { ews, service } = await this.connection.get();
    return compose(ews, service, request, this.config.timeoutMs, this.config.ews.email);
  }

  async listFolders(query: ListFoldersQuery): Promise<ListFoldersResult> {
    const { ews, service } = await this.connection.get();
    return listFolders(ews, service, query, this.config.timeoutMs);
  }

  async resolveRecipients(names: string[]): Promise<ResolveRecipientsResult> {
    const { ews, service } = await this.connection.get();
    return resolveRecipients(ews, service, names, this.config.timeoutMs);
  }

  async downloadAttachment(request: DownloadAttachmentRequest): Promise<DownloadAttachmentResult> {
    const { ews, service } = await this.connection.get();
    return downloadAttachment(ews, service, request, this.config, this.config.timeoutMs);
  }

  async updateDraft(request: UpdateDraftRequest): Promise<UpdateDraftResult> {
    const { ews, service } = await this.connection.get();
    return updateDraft(ews, service, request, this.config.timeoutMs);
  }

  async sendDraft(draftId: string): Promise<SendDraftResult> {
    const { ews, service } = await this.connection.get();
    return sendDraft(ews, service, draftId, this.config.timeoutMs);
  }

  async createFolder(path: string): Promise<FolderMutationResult> {
    const { ews, service } = await this.connection.get();
    return createFolder(ews, service, path, this.config.timeoutMs);
  }

  async renameFolder(path: string, newName: string): Promise<FolderMutationResult> {
    const { ews, service } = await this.connection.get();
    return renameFolder(ews, service, path, newName, this.config.timeoutMs);
  }

  async deleteFolder(path: string, recursive: boolean): Promise<FolderMutationResult> {
    const { ews, service } = await this.connection.get();
    return deleteFolder(ews, service, path, recursive, this.config.timeoutMs);
  }

  async emptyFolder(path: string, includeSubfolders: boolean): Promise<FolderMutationResult> {
    const { ews, service } = await this.connection.get();
    return emptyFolder(ews, service, path, includeSubfolders, this.config.timeoutMs);
  }

  async moveEmails(
    messageIds: string[],
    destination: string,
    createIfMissing: boolean,
  ): Promise<MoveEmailsResult> {
    const { ews, service } = await this.connection.get();
    return moveEmails(ews, service, messageIds, destination, createIfMissing, this.config.timeoutMs);
  }

  async markEmails(request: MarkEmailsRequest): Promise<MarkEmailsResult> {
    const { ews, service } = await this.connection.get();
    return markEmails(ews, service, request, this.config.timeoutMs);
  }

  async deleteEmails(messageIds: string[], permanent: boolean): Promise<DeleteEmailsResult> {
    const { ews, service } = await this.connection.get();
    return deleteEmails(ews, service, messageIds, permanent, this.config.timeoutMs);
  }
}
