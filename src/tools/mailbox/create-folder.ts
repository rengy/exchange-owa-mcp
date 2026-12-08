import { z } from 'zod';
import { ok } from '../shared/result.js';
import type { ToolDefinition } from '../types.js';

const inputSchema = z.object({ path: z.string().min(1) });
const outputSchema = z.object({ created: z.boolean(), path: z.string() });

export const createFolderTool: ToolDefinition = {
  name: 'create_folder',
  title: 'Create folder',
  description:
    'Create one folder at the given path. The parent must already exist; use list_folders to check. ' +
    'Does not create missing parents.',
  toolset: 'mailbox',
  minMode: 'standard',
  inputSchema,
  outputSchema,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  async handler(args, ctx) {
    const result = await ctx.mail.createFolder(args.path);
    return ok(`文件夹已创建：${result.path}`, { created: true, path: result.path });
  },
};
