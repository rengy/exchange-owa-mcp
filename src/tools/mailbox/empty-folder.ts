import { z } from 'zod';
import { ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({
  path: z.string().min(1),
  include_subfolders: z.boolean().default(false),
});
const outputSchema = z.object({
  emptied: z.boolean(),
  path: z.string(),
  deleted_items: z.number(),
});

export const emptyFolderTool: ToolDefinition = {
  name: 'empty_folder',
  title: 'Empty folder',
  description:
    'Permanently delete all items in a folder, optionally including subfolders. Cannot be undone. ' +
    'Use only when the user explicitly asks to empty this folder; restate the folder path and scope before calling.',
  toolset: 'mailbox',
  minMode: 'full',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.emptyFolder(args.path, args.include_subfolders);
    return ok(`文件夹已清空：${result.path}（${result.deletedItems ?? 0} 封邮件）`, {
      emptied: true,
      path: result.path,
      deleted_items: result.deletedItems ?? 0,
    });
  },
};
