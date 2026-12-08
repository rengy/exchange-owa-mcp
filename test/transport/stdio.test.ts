import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { describe, expect, it } from 'vitest';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const env = {
  ...process.env,
  EWS_MCP_SERVER_URL: 'owa.example.com',
  EWS_MCP_USERNAME: 'CORP\\user',
  EWS_MCP_EMAIL: 'user@example.com',
  EWS_MCP_PASSWORD: 'secret',
  EWS_MCP_LOG_LEVEL: 'error',
  EWS_MCP_TOOLSETS: 'core,discovery,attachments',
} as Record<string, string>;

describe('stdio transport', () => {
  it('performs the MCP handshake and calls a tool', async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', 'src/index.ts'],
      cwd: projectRoot,
      env,
    });
    const client = new Client({ name: 'stdio-test', version: '1.0.0' });
    try {
      await client.connect(transport);

      const listed = await client.listTools();
      expect(listed.tools.map((tool) => tool.name)).toEqual([
        'list_emails',
        'get_email',
        'send_email',
        'send_reply',
        'send_forward',
        'list_folders',
        'resolve_recipients',
        'get_account_info',
        'test_connection',
        'download_attachment',
        'update_draft',
        'send_draft',
      ]);

      const result = await client.callTool({ name: 'get_account_info', arguments: {} });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        email: 'user@example.com',
        transport: 'stdio',
        mode: 'standard',
      });
    } finally {
      await client.close();
    }
  });
});
