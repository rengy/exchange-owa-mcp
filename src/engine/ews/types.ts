/* Minimal structural types for the untyped `ews-javascript-api` CJS package. */

export interface EwsAddress {
  Name: string | null;
  Address: string;
}

export interface EwsCollection<T> {
  Count: number;
  _getItem(index: number): T;
}

export interface EwsAttachmentCollection extends EwsCollection<EwsAttachment> {
  AddFileAttachment(name: string, base64Content: string): EwsAttachment;
  Remove(attachment: EwsAttachment): void;
}

export interface EwsAddressCollection extends EwsCollection<EwsAddress> {
  Add(value: string | EwsAddress): EwsAddress;
  AddRange(values: Array<string | EwsAddress>): void;
  Clear(): void;
}

export interface EwsAttachment {
  Name: string;
  ContentType: string;
  Size: number;
  Id?: { UniqueId?: string; ToString?: () => string };
  Base64Content?: string;
  Load?: () => Promise<void>;
}

export interface EwsMessage {
  Id: { UniqueId: string };
  Subject: string;
  Sender: EwsAddress;
  From?: EwsAddress | null;
  ToRecipients: EwsAddressCollection;
  CcRecipients: EwsAddressCollection;
  BccRecipients: EwsAddressCollection;
  Body: { Text: string } | null;
  BodyPrefix?: { Text: string } | null;
  TextBody: { Text: string } | null;
  Attachments: EwsAttachmentCollection;
  DateTimeReceived: { ToISOString(): string } | null;
  DateTimeSent: { ToISOString(): string } | null;
  Size: number;
  IsRead: boolean;
  HasAttachments: boolean;
  Importance: number;
  IsReadReceiptRequested?: boolean;
  IsDraft?: boolean;
  Flag?: { FlagStatus: number } | null;
  Move(destinationFolder: unknown): Promise<unknown>;
  ConversationId?: { UniqueId?: string; ToString?: () => string } | null;
  InternetMessageHeaders?: EwsCollection<{ name: string; value: string }>;
  CreateReply(replyAll: boolean): EwsMessage;
  CreateForward(): EwsMessage;
  Send(): Promise<void>;
  SendAndSaveCopy(): Promise<void>;
  Save(folder: unknown): Promise<unknown>;
  Update(): Promise<void>;
}

export interface EwsView {
  OrderBy: { Add(property: unknown, direction: number): void };
}

export interface EwsItemViewConstructor {
  new (pageSize: number, offset?: number): EwsView;
}

export interface EwsPropertySetConstructor {
  new (basePropertySet: number, additionalProperties?: unknown[]): unknown;
  FirstClassProperties: unknown;
}

export interface EwsFolder {
  Id: unknown;
  DisplayName: string;
  UnreadCount: number;
  TotalCount: number;
  ChildFolderCount: number;
  WellKnownFolderName?: unknown;
  Save(parentFolder: unknown): Promise<void>;
  Update(): Promise<void>;
  Delete(deleteMode: number): Promise<void>;
  Empty(deleteMode: number, deleteSubFolders: boolean): Promise<void>;
}

export interface EwsFolderConstructor {
  new (service: unknown): EwsFolder;
  Bind(service: unknown, id: unknown, propertySet?: unknown): Promise<EwsFolder>;
}

export interface EwsModule {
  ConfigurationApi: { ConfigureXHR(api: unknown): void };
  CreateResponseObjectRequest?: { prototype: object };
  ExchangeVersion: Record<string, number>;
  WellKnownFolderName: Record<string, number>;
  Importance: { Low: number; Normal: number; High: number };
  SortDirection: { Ascending: number; Descending: number };
  LogicalOperator: { And: number; Or: number };
  BodyType: { HTML: number; Text: number };
  BasePropertySet: { IdOnly: number; FirstClassProperties: number };
  Uri: new (url: string) => unknown;
  WebCredentials: new (username: string, password: string) => unknown;
  EmailAddress: new (address: string, name?: string) => EwsAddress;
  ItemId: new (uniqueId: string) => unknown;
  DateTime: new (date: Date) => { ToISOString(): string };
  MessageBody: new (bodyType: number, text: string) => { Text: string };
  FileAttachment: new (service: unknown) => EwsAttachment;
  FolderView: new (pageSize: number, offset?: number) => unknown;
  Folder: EwsFolderConstructor;
  FolderSchema: Record<string, unknown>;
  ResolveNameSearchLocation: Record<string, number>;
  ItemFlagStatus: Record<string, number>;
  Flag: new () => { FlagStatus: number };
  DeleteMode: { HardDelete: number; SoftDelete: number; MoveToDeletedItems: number };
  ItemView: EwsItemViewConstructor;
  PropertySet: EwsPropertySetConstructor;
  SearchFilter: {
    IsEqualTo: new (property: unknown, value: unknown) => unknown;
    ContainsSubstring: new (property: unknown, value: string) => unknown;
    IsGreaterThanOrEqualTo: new (property: unknown, value: unknown) => unknown;
    IsLessThanOrEqualTo: new (property: unknown, value: unknown) => unknown;
    SearchFilterCollection: new (logicalOperator: number, filters?: unknown[]) => unknown;
  };
  EmailMessage: {
    new (service: unknown): EwsMessage;
    Bind(service: unknown, id: unknown, propertySet?: unknown): Promise<EwsMessage>;
  };
  EmailMessageSchema: Record<string, unknown>;
  ItemSchema: Record<string, unknown>;
  ExchangeService: new (version?: number) => EwsService;
}

export interface EwsService {
  Credentials: unknown;
  Url: unknown;
  FindItems(
    folder: unknown,
    filterOrQuery: unknown,
    view?: unknown,
  ): Promise<{
    TotalCount: number;
    MoreAvailable: boolean;
    Items: EwsMessage[];
  }>;
  FindFolders(
    folder: unknown,
    view: unknown,
  ): Promise<{
    TotalCount: number;
    MoreAvailable: boolean;
    Folders: EwsFolder[];
  }>;
  ResolveName(
    name: string,
    location: number,
    returnContactDetails: boolean,
  ): Promise<{
    Count: number;
    _getItem(index: number): { Mailbox?: EwsAddress | null } | null;
  }>;
  DeleteItem(itemId: unknown, deleteMode: number): Promise<void>;
}

export async function loadEwsModule(): Promise<EwsModule> {
  const mod: unknown = await import('ews-javascript-api');
  const candidate = mod as { default?: EwsModule } & EwsModule;
  return candidate.default ?? candidate;
}

export async function loadXhrConstructor(): Promise<
  new (
    options: unknown,
  ) => { useProxy(url: string): unknown }
> {
  const mod = (await import('@ewsjs/xhr')) as unknown as {
    XhrApi?: new (options: unknown) => { useProxy(url: string): unknown };
    default?: { XhrApi?: new (options: unknown) => { useProxy(url: string): unknown } };
  };
  const Xhr = mod.XhrApi ?? mod.default?.XhrApi;
  if (!Xhr) throw new Error('无法加载 @ewsjs/xhr 的 XhrApi');
  return Xhr;
}
