import { ExchangeError } from '../errors.js';
import type { EwsFolder, EwsModule, EwsService } from './types.js';

const WELL_KNOWN_ALIASES: Record<string, string> = {
  inbox: 'Inbox',
  sent: 'SentItems',
  drafts: 'Drafts',
  deleted: 'DeletedItems',
  junk: 'JunkEmail',
  outbox: 'Outbox',
  archive: 'ArchiveRoot',
};

const PAGE_SIZE = 200;

export function folderDisplayName(path: string): string {
  const cleaned = path.trim().replace(/^\/+|\/+$/g, '');
  return cleaned === '' ? 'inbox' : cleaned;
}

export async function resolveFolder(ews: EwsModule, service: EwsService, path: string): Promise<unknown> {
  const cleaned = path.trim().replace(/^\/+|\/+$/g, '');
  if (cleaned === '') return ews.WellKnownFolderName.Inbox;

  const alias = WELL_KNOWN_ALIASES[cleaned.toLowerCase()];
  if (alias) return ews.WellKnownFolderName[alias];

  let current: unknown = ews.WellKnownFolderName.MsgFolderRoot;
  for (const segment of cleaned.split('/')) {
    const result = await service.FindFolders(current, new ews.FolderView(PAGE_SIZE));
    const match = findChild(result.Folders, segment);
    if (!match) {
      throw new ExchangeError(
        'FOLDER_NOT_FOUND',
        `找不到文件夹：${path}`,
        '用 list_folders 查看可用路径，或使用 inbox/sent/drafts/deleted/junk/outbox',
      );
    }
    current = match.Id;
  }
  return current;
}

function findChild(folders: EwsFolder[], name: string): EwsFolder | undefined {
  const target = name.trim().toLowerCase();
  return folders.find((folder) => (folder.DisplayName ?? '').trim().toLowerCase() === target);
}
