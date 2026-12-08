import { z } from 'zod';
import { ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  parent: z.string().min(1).default('/'),
  depth: z.number().int().min(1).max(3).default(1),
  include_counts: z.boolean().default(true),
});

const folderSchema = z.object({
  path: z.string(),
  name: z.string(),
  well_known: z.string().optional(),
  unread_count: z.number(),
  total_count: z.number(),
  child_count: z.number(),
});

const outputSchema = z.object({
  folders: z.array(folderSchema),
  timezone: z.string(),
});

export const listFoldersTool: ToolDefinition = {
  name: 'list_folders',
  title: 'List folders',
  description:
    'List Exchange folders under a parent path, with optional unread/total counts. ' +
    'Use it to discover folder paths before moving emails or creating folders. Read-only.',
  toolset: 'discovery',
  minMode: 'read-only',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.listFolders({
      parent: args.parent,
      depth: args.depth,
      includeCounts: args.include_counts,
    });
    const text =
      result.folders.length === 0
        ? `文件夹 ${args.parent} 下没有子文件夹。`
        : `列出 ${result.folders.length} 个文件夹（${args.parent}，深度 ${args.depth}）。`;
    return ok(text, {
      folders: result.folders.map((folder) => ({
        path: folder.path,
        name: folder.name,
        ...(folder.wellKnown ? { well_known: folder.wellKnown } : {}),
        unread_count: folder.unreadCount,
        total_count: folder.totalCount,
        child_count: folder.childCount,
      })),
      timezone: ctx.config.timezone,
    });
  },
};
