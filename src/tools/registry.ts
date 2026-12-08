import type { McpServer } from '@modelcontextprotocol/server';
import type { AppContext } from '../app.js';
import type { AppConfig, Mode } from '../config/schema.js';
import { ExchangeError } from '../engine/errors.js';
import { downloadAttachmentTool } from './attachments/download-attachment.js';
import { getEmailTool } from './core/get-email.js';
import { listEmailsTool } from './core/list-emails.js';
import { sendEmailTool } from './core/send-email.js';
import { sendForwardTool } from './core/send-forward.js';
import { sendReplyTool } from './core/send-reply.js';
import { getAccountInfoTool } from './discovery/get-account-info.js';
import { listFoldersTool } from './discovery/list-folders.js';
import { resolveRecipientsTool } from './discovery/resolve-recipients.js';
import { testConnectionTool } from './discovery/test-connection.js';
import { createFolderTool } from './mailbox/create-folder.js';
import { deleteEmailsTool } from './mailbox/delete-emails.js';
import { deleteFolderTool } from './mailbox/delete-folder.js';
import { emptyFolderTool } from './mailbox/empty-folder.js';
import { markEmailsTool } from './mailbox/mark-emails.js';
import { moveEmailsTool } from './mailbox/move-emails.js';
import { renameFolderTool } from './mailbox/rename-folder.js';
import { sendDraftTool } from './mailbox/send-draft.js';
import { updateDraftTool } from './mailbox/update-draft.js';
import { fail } from './shared/result.js';
import type { ToolDefinition, ToolManifestEntry } from './types.js';

const ALL_TOOLS: ToolDefinition[] = [
  listEmailsTool,
  getEmailTool,
  sendEmailTool,
  sendReplyTool,
  sendForwardTool,
  listFoldersTool,
  resolveRecipientsTool,
  getAccountInfoTool,
  testConnectionTool,
  downloadAttachmentTool,
  updateDraftTool,
  sendDraftTool,
  createFolderTool,
  renameFolderTool,
  deleteFolderTool,
  emptyFolderTool,
  moveEmailsTool,
  markEmailsTool,
  deleteEmailsTool,
];

const MODE_RANK: Record<Mode, number> = {
  'read-only': 0,
  standard: 1,
  full: 2,
};

export function selectTools(config: AppConfig): ToolDefinition[] {
  const rank = MODE_RANK[config.tools.mode];
  return ALL_TOOLS.filter(
    (tool) => config.tools.toolsets.includes(tool.toolset) && MODE_RANK[tool.minMode] <= rank,
  );
}

export function registerTools(server: McpServer, ctx: AppContext): void {
  for (const tool of selectTools(ctx.config)) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.inputSchema as never,
        ...(tool.outputSchema ? { outputSchema: tool.outputSchema as never } : {}),
        annotations: tool.annotations,
      },
      (async (args: Record<string, unknown>) => {
        try {
          return await tool.handler(args ?? {}, ctx);
        } catch (error) {
          if (error instanceof ExchangeError) {
            return fail(error.code, error.message, error.hint, error.retryable);
          }
          const message = error instanceof Error ? error.message : String(error);
          return fail('UPSTREAM_ERROR', message, '设置 EWS_MCP_LOG_LEVEL=debug 查看细节', false);
        }
      }) as never,
    );
  }
}

export function toolManifest(config: AppConfig): ToolManifestEntry[] {
  return selectTools(config).map((tool) => ({
    name: tool.name,
    title: tool.title,
    toolset: tool.toolset,
    minMode: tool.minMode,
    annotations: tool.annotations,
    description: tool.description,
  }));
}
