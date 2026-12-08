import { ExchangeError } from '../errors.js';
import type { FolderDto, FolderMutationResult, ListFoldersQuery, ListFoldersResult } from '../mail-engine.js';
import { withEwsTimeout } from './connection.js';
import { mapEwsError } from './errors.js';
import { resolveFolder } from './folders.js';
import type { EwsFolder, EwsModule, EwsService } from './types.js';

const ALIASES = new Set(['inbox', 'sent', 'drafts', 'deleted', 'junk', 'outbox', 'archive']);
const ALIAS_BY_KIND: Record<string, string> = {
  inbox: 'inbox',
  sentitems: 'sent',
  drafts: 'drafts',
  deleteditems: 'deleted',
  junkemail: 'junk',
  outbox: 'outbox',
  archiveroot: 'archive',
};

function normalizePath(path: string): string {
  const trimmed = path.trim().replace(/^\/+|\/+$/g, '');
  return trimmed === '' ? '/' : `/${trimmed}`;
}

function isRoot(path: string): boolean {
  return normalizePath(path) === '/';
}

function assertFolderName(name: string): void {
  if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\\')) {
    throw new ExchangeError('INVALID_ARGUMENT', `非法文件夹名：${name}`, '名称不能为空，不能包含 / 或 \\');
  }
  if (name.length > 255) {
    throw new ExchangeError('INVALID_ARGUMENT', '文件夹名超过 255 字符');
  }
}

function safeNumber(folder: EwsFolder, key: 'UnreadCount' | 'TotalCount' | 'ChildFolderCount'): number {
  try {
    const value = folder[key];
    return typeof value === 'number' ? value : 0;
  } catch {
    return 0;
  }
}

function wellKnownAlias(ews: EwsModule, folder: EwsFolder): string | undefined {
  let raw: unknown;
  try {
    raw = folder.WellKnownFolderName;
  } catch {
    return undefined;
  }
  if (typeof raw === 'number') {
    const name = (ews.WellKnownFolderName as Record<string, unknown>)[String(raw)];
    return typeof name === 'string' ? ALIAS_BY_KIND[name.toLowerCase()] : undefined;
  }
  if (typeof raw === 'string') return ALIAS_BY_KIND[raw.toLowerCase()];
  return undefined;
}

async function bindFolder(
  ews: EwsModule,
  service: EwsService,
  id: unknown,
  timeoutMs: number,
): Promise<EwsFolder> {
  const properties = [
    ews.FolderSchema.DisplayName,
    ews.FolderSchema.TotalCount,
    ews.FolderSchema.UnreadCount,
    ews.FolderSchema.ChildFolderCount,
    ews.FolderSchema.WellKnownFolderName,
  ].filter(Boolean);
  return withEwsTimeout(
    ews.Folder.Bind(service, id, new ews.PropertySet(ews.BasePropertySet.IdOnly, properties)),
    timeoutMs,
    '读取文件夹超时',
  );
}

async function walk(
  ews: EwsModule,
  service: EwsService,
  parentId: unknown,
  parentPath: string,
  depth: number,
  includeCounts: boolean,
  timeoutMs: number,
  output: FolderDto[],
): Promise<void> {
  if (depth <= 0) return;
  const result = await withEwsTimeout(
    service.FindFolders(parentId, new ews.FolderView(200)),
    timeoutMs,
    '列出文件夹超时',
  );
  const children: FolderDto[] = [];
  for (const child of result.Folders) {
    const bound = includeCounts ? await bindFolder(ews, service, child.Id, timeoutMs) : child;
    const name = bound.DisplayName || child.DisplayName || '';
    const path = `${parentPath === '/' ? '' : parentPath}/${name}`;
    const alias = wellKnownAlias(ews, bound);
    children.push({
      path,
      name,
      ...(alias ? { wellKnown: alias } : {}),
      unreadCount: includeCounts ? safeNumber(bound, 'UnreadCount') : 0,
      totalCount: includeCounts ? safeNumber(bound, 'TotalCount') : 0,
      childCount: safeNumber(bound, 'ChildFolderCount'),
    });
  }
  children.sort((a, b) => a.name.localeCompare(b.name));
  output.push(...children);
  if (depth > 1) {
    for (const child of result.Folders) {
      const name = child.DisplayName || '';
      await walk(
        ews,
        service,
        child.Id,
        `${parentPath === '/' ? '' : parentPath}/${name}`,
        depth - 1,
        includeCounts,
        timeoutMs,
        output,
      );
    }
  }
}

export async function listFolders(
  ews: EwsModule,
  service: EwsService,
  query: ListFoldersQuery,
  timeoutMs: number,
): Promise<ListFoldersResult> {
  const parent = normalizePath(query.parent);
  try {
    const parentId = isRoot(parent)
      ? ews.WellKnownFolderName.MsgFolderRoot
      : await resolveFolder(ews, service, parent);
    const folders: FolderDto[] = [];
    await walk(ews, service, parentId, parent, query.depth, query.includeCounts, timeoutMs, folders);
    return { folders };
  } catch (error) {
    throw mapEwsError(error);
  }
}

export async function createFolder(
  ews: EwsModule,
  service: EwsService,
  path: string,
  timeoutMs: number,
): Promise<FolderMutationResult> {
  const normalized = normalizePath(path);
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new ExchangeError('INVALID_ARGUMENT', '不能创建根文件夹');
  }
  const name = segments[segments.length - 1] ?? '';
  assertFolderName(name);
  const parentPath = segments.length === 1 ? '/' : `/${segments.slice(0, -1).join('/')}`;
  try {
    // Idempotent: if the exact path already exists, treat the call as success.
    try {
      await resolveFolder(ews, service, normalized);
      return { created: true, path: normalized };
    } catch (error) {
      if (!(error instanceof ExchangeError) || error.code !== 'FOLDER_NOT_FOUND') throw error;
    }
    const parentId = isRoot(parentPath)
      ? ews.WellKnownFolderName.MsgFolderRoot
      : await resolveFolder(ews, service, parentPath);
    const folder = new ews.Folder(service);
    folder.DisplayName = name;
    await withEwsTimeout(folder.Save(parentId), timeoutMs, '创建文件夹超时');
    return { created: true, path: normalized };
  } catch (error) {
    throw mapEwsError(error);
  }
}

async function resolveMutableFolder(
  ews: EwsModule,
  service: EwsService,
  path: string,
  timeoutMs: number,
): Promise<{ folder: EwsFolder; normalized: string }> {
  const normalized = normalizePath(path);
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) {
    throw new ExchangeError('INVALID_ARGUMENT', '不能操作根文件夹');
  }
  if (segments.length === 1 && ALIASES.has(segments[0]?.toLowerCase() ?? '')) {
    throw new ExchangeError('FORBIDDEN', `不能修改系统文件夹：${normalized}`);
  }
  const id = await resolveFolder(ews, service, normalized);
  const folder = await bindFolder(ews, service, id, timeoutMs);
  const alias = wellKnownAlias(ews, folder);
  if (alias) {
    throw new ExchangeError('FORBIDDEN', `不能修改系统文件夹：${alias}`);
  }
  return { folder, normalized };
}

export async function renameFolder(
  ews: EwsModule,
  service: EwsService,
  path: string,
  newName: string,
  timeoutMs: number,
): Promise<FolderMutationResult> {
  assertFolderName(newName);
  try {
    const { folder, normalized } = await resolveMutableFolder(ews, service, path, timeoutMs);
    folder.DisplayName = newName;
    await withEwsTimeout(folder.Update(), timeoutMs, '重命名文件夹超时');
    const parent = normalized.slice(0, normalized.lastIndexOf('/'));
    return { renamed: true, path: `${parent}/${newName}` };
  } catch (error) {
    throw mapEwsError(error);
  }
}

export async function deleteFolder(
  ews: EwsModule,
  service: EwsService,
  path: string,
  recursive: boolean,
  timeoutMs: number,
): Promise<FolderMutationResult> {
  try {
    const { folder, normalized } = await resolveMutableFolder(ews, service, path, timeoutMs);
    const children = folder.ChildFolderCount ?? 0;
    const items = folder.TotalCount ?? 0;
    if (!recursive && (children > 0 || items > 0)) {
      throw new ExchangeError(
        'INVALID_ARGUMENT',
        `文件夹非空（${items} 封邮件，${children} 个子文件夹）`,
        '传 recursive=true 才会删除非空文件夹',
      );
    }
    await withEwsTimeout(folder.Delete(ews.DeleteMode.HardDelete), timeoutMs, '删除文件夹超时');
    return { deleted: true, path: normalized };
  } catch (error) {
    throw mapEwsError(error);
  }
}

async function countItems(
  ews: EwsModule,
  service: EwsService,
  folder: EwsFolder,
  includeSubfolders: boolean,
  timeoutMs: number,
  depth = 0,
): Promise<number> {
  let total = safeNumber(folder, 'TotalCount');
  if (!includeSubfolders || depth >= 5) return total;
  const result = await withEwsTimeout(
    service.FindFolders(folder.Id, new ews.FolderView(200)),
    timeoutMs,
    '统计文件夹超时',
  );
  for (const child of result.Folders) {
    const bound = await bindFolder(ews, service, child.Id, timeoutMs);
    total += safeNumber(bound, 'TotalCount');
    total += await countItems(ews, service, bound, includeSubfolders, timeoutMs, depth + 1);
  }
  return total;
}

export async function emptyFolder(
  ews: EwsModule,
  service: EwsService,
  path: string,
  includeSubfolders: boolean,
  timeoutMs: number,
): Promise<FolderMutationResult> {
  try {
    const { folder, normalized } = await resolveMutableFolder(ews, service, path, timeoutMs);
    const deletedItems = await countItems(ews, service, folder, includeSubfolders, timeoutMs);
    await withEwsTimeout(
      folder.Empty(ews.DeleteMode.HardDelete, includeSubfolders),
      timeoutMs,
      '清空文件夹超时',
    );
    return { emptied: true, path: normalized, deletedItems };
  } catch (error) {
    throw mapEwsError(error);
  }
}

export async function ensureFolder(
  ews: EwsModule,
  service: EwsService,
  path: string,
  timeoutMs: number,
): Promise<unknown> {
  const normalized = normalizePath(path);
  try {
    return await resolveFolder(ews, service, normalized);
  } catch (error) {
    if (!(error instanceof ExchangeError) || error.code !== 'FOLDER_NOT_FOUND') throw error;
  }

  const segments = normalized.split('/').filter(Boolean);
  let parentId: unknown = ews.WellKnownFolderName.MsgFolderRoot;
  let currentPath = '';
  for (const segment of segments) {
    assertFolderName(segment);
    currentPath = `${currentPath}/${segment}`;
    try {
      parentId = await resolveFolder(ews, service, currentPath);
    } catch (error) {
      if (!(error instanceof ExchangeError) || error.code !== 'FOLDER_NOT_FOUND') throw error;
      const folder = new ews.Folder(service);
      folder.DisplayName = segment;
      await withEwsTimeout(folder.Save(parentId), timeoutMs, '创建目标文件夹超时');
      parentId = folder.Id;
    }
  }
  return parentId;
}
