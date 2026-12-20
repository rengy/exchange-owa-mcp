import { z } from 'zod';
import { ok } from '../shared/result.js';
import { formatFolderList } from '../shared/text-format.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  parent: z
    .string()
    .min(1)
    .default('/')
    .describe('父路径；支持 inbox/sent/drafts/deleted/junk/outbox 别名或 /Inbox/... 路径'),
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
    const text = formatFolderList(result.folders, args.parent, args.include_counts);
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
