export type Delivery = 'draft' | 'send';
export type ComposeKind = 'new' | 'reply' | 'forward';
export type BodyType = 'html' | 'text';
export type BodyFormat = 'text' | 'html' | 'both';
export type SortOrder = 'received_desc' | 'received_asc';
export type Importance = 'low' | 'normal' | 'high';

export interface EmailAddressDto {
  name: string;
  email: string;
}

export interface AttachmentMeta {
  attachmentId: string;
  name: string;
  sizeBytes: number;
  contentType: string;
}

export interface EmailSummary {
  messageId: string;
  subject: string;
  sender: EmailAddressDto;
  receivedAt: string;
  sentAt: string;
  sizeBytes: number;
  isRead: boolean;
  hasAttachments: boolean;
  importance: Importance;
  folder: string;
  preview?: string;
}

export interface EmailDetail extends EmailSummary {
  to: EmailAddressDto[];
  cc: EmailAddressDto[];
  bcc: EmailAddressDto[];
  conversationId?: string;
  body: {
    text?: string;
    html?: string;
    truncated: boolean;
    chars: number;
  };
  attachments: AttachmentMeta[];
  internetMessageHeaders?: Array<{ name: string; value: string }>;
}

export interface FindEmailsQuery {
  folders: string[];
  senders?: string[];
  subjectContains?: string[];
  query?: string;
  startDate?: string;
  endDate?: string;
  unreadOnly?: boolean;
  hasAttachments?: boolean;
  importance?: Importance;
  page: number;
  pageSize: number;
  sort: SortOrder;
  includePreview?: boolean;
  previewChars?: number;
}

export interface FindEmailsResult {
  emails: EmailSummary[];
  total?: number;
  hasMore: boolean;
  folders: string[];
}

export interface GetEmailOptions {
  bodyFormat: BodyFormat;
  maxBodyChars: number;
  includeHeaders: boolean;
}

export interface ComposeAttachment {
  path?: string;
  contentBase64?: string;
  filename?: string;
  contentType?: string;
  sizeBytes?: number;
}

export interface ComposeRequest {
  kind: ComposeKind;
  delivery: Delivery;
  importance?: Importance;
  requestReadReceipt?: boolean;
  to?: string[];
  cc?: string[];
  bcc?: string[];
  subject?: string;
  body?: string;
  bodyType?: BodyType;
  attachments?: ComposeAttachment[];
  replyAll?: boolean;
  additionalTo?: string[];
  referenceId?: string;
}

export interface ComposeResult {
  delivery: Delivery;
  subject: string;
  draftId?: string;
  sent?: boolean;
  messageId?: string;
  to: string[];
  cc: string[];
  bcc: string[];
  attachments: AttachmentMeta[];
  originalSubject?: string;
  replyTo?: string;
  savedAt?: string;
  sentAt?: string;
}

export interface FolderDto {
  path: string;
  name: string;
  wellKnown?: string;
  unreadCount: number;
  totalCount: number;
  childCount: number;
}

export interface ListFoldersQuery {
  parent: string;
  depth: number;
  includeCounts: boolean;
}

export interface ListFoldersResult {
  folders: FolderDto[];
}

export interface RecipientMatch {
  name: string;
  email: string;
  routingType: string;
}

export interface ResolveRecipientsResult {
  results: Array<{ input: string; matches: RecipientMatch[] }>;
}

export interface DownloadAttachmentRequest {
  messageId: string;
  attachmentId?: string;
  attachmentName?: string;
  savePath?: string;
  overwrite: boolean;
  returnBase64: boolean;
}

export interface DownloadAttachmentResult {
  savedPath?: string;
  name: string;
  sizeBytes: number;
  contentType: string;
  sha256: string;
  contentBase64?: string;
}

export interface UpdateDraftRequest {
  draftId: string;
  to?: string[];
  cc?: string[];
  bcc?: string[];
  replaceRecipients: boolean;
  subject?: string;
  body?: string;
  bodyType?: BodyType;
  attachmentsAdd?: ComposeAttachment[];
  attachmentsRemove?: string[];
}

export interface UpdateDraftResult {
  updated: true;
  draftId: string;
  changedFields: string[];
}

export interface SendDraftResult {
  sent: true;
  messageId: string;
  sentAt: string;
}

export interface FolderMutationResult {
  created?: true;
  renamed?: true;
  deleted?: true;
  emptied?: true;
  path: string;
  deletedItems?: number;
}

export interface MoveEmailsResult {
  moved: number;
  failed: Array<{ messageId: string; code: string; message: string }>;
  destination: string;
}

export interface MarkEmailsRequest {
  messageIds: string[];
  isRead?: boolean;
  flag?: 'none' | 'flagged' | 'complete';
  importance?: Importance;
}

export interface MarkEmailsResult {
  updated: number;
  failed: Array<{ messageId: string; code: string; message: string }>;
}

export interface DeleteEmailsResult {
  deleted: number;
  permanent: boolean;
  failed: Array<{ messageId: string; code: string; message: string }>;
}

export interface MailEngine {
  findEmails(query: FindEmailsQuery): Promise<FindEmailsResult>;
  getEmail(messageId: string, options: GetEmailOptions, folderHint?: string): Promise<EmailDetail>;
  compose(request: ComposeRequest): Promise<ComposeResult>;
  listFolders(query: ListFoldersQuery): Promise<ListFoldersResult>;
  resolveRecipients(names: string[]): Promise<ResolveRecipientsResult>;
  downloadAttachment(request: DownloadAttachmentRequest): Promise<DownloadAttachmentResult>;
  updateDraft(request: UpdateDraftRequest): Promise<UpdateDraftResult>;
  sendDraft(draftId: string): Promise<SendDraftResult>;
  createFolder(path: string): Promise<FolderMutationResult>;
  renameFolder(path: string, newName: string): Promise<FolderMutationResult>;
  deleteFolder(path: string, recursive: boolean): Promise<FolderMutationResult>;
  emptyFolder(path: string, includeSubfolders: boolean): Promise<FolderMutationResult>;
  moveEmails(messageIds: string[], destination: string, createIfMissing: boolean): Promise<MoveEmailsResult>;
  markEmails(request: MarkEmailsRequest): Promise<MarkEmailsResult>;
  deleteEmails(messageIds: string[], permanent: boolean): Promise<DeleteEmailsResult>;
}
