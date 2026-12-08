import { z } from 'zod';
import { ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({ path: z.string().min(1), new_name: z.string().min(1).max(255) });
const outputSchema = z.object({ renamed: z.boolean(), path: z.string() });

export const renameFolderTool: ToolDefinition = {
  name: 'rename_folder',
  title: 'Rename folder',
  description: 'Rename a non-system folder. Fails if a sibling with the new name already exists.',
  toolset: 'mailbox',
  minMode: 'standard',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.renameFolder(args.path, args.new_name);
    return ok(`文件夹已重命名为：${result.path}`, { renamed: true, path: result.path });
  },
};
