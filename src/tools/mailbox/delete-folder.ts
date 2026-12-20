import { z } from 'zod';
import { ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({ path: z.string().min(1), recursive: z.boolean().default(false) });
const outputSchema = z.object({ deleted: z.boolean(), path: z.string() });

export const deleteFolderTool: ToolDefinition = {
  name: 'delete_folder',
  title: 'Delete folder',
  description:
    'Permanently delete a non-system folder. Non-empty folders require recursive=true. ' +
    'Use only when the user explicitly asks to delete this folder; this cannot be undone; restate the folder path before calling.',
  toolset: 'mailbox',
  minMode: 'full',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.deleteFolder(args.path, args.recursive);
    return ok(`文件夹已删除：${result.path}`, { deleted: true, path: result.path });
  },
};
