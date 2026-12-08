import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAppContext } from '../../src/app.js';
import { appConfigSchema } from '../../src/config/schema.js';
import { silentLogger } from '../../src/infra/logger.js';
import { type HttpRunningTransport, startHttpServer } from '../../src/transports/http.js';

let running: HttpRunningTransport;

beforeAll(async () => {
  const config = appConfigSchema.parse({
    transport: 'http',
    ews: {
      serverUrl: 'https://owa.example.com/EWS/Exchange.asmx',
      username: 'CORP\\user',
      email: 'user@example.com',
      password: 'secret',
    },
    http: { host: '127.0.0.1', port: 1, authToken: 'test-token' },
    tools: { toolsets: ['core', 'discovery', 'attachments'] },
  });
  config.http.port = 0;
  running = await startHttpServer(createAppContext(config, silentLogger()));
});

afterAll(async () => {
  await running.close();
});

describe('streamable http transport', () => {
  it('exposes the health endpoint without auth', async () => {
    const response = await fetch(`http://127.0.0.1:${running.port}/healthz`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; transport: string };
    expect(body.status).toBe('ok');
    expect(body.transport).toBe('http');
  });

  it('rejects requests without a bearer token', async () => {
    const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    });
    expect(response.status).toBe(401);
  });

  it('answers GET on the MCP endpoint with 405', async () => {
    const response = await fetch(`http://127.0.0.1:${running.port}/mcp`, {
      headers: { authorization: 'Bearer test-token' },
    });
    expect(response.status).toBe(405);
  });

  it('performs the MCP handshake over HTTP', async () => {
    const transport = new StreamableHTTPClientTransport(new URL(running.url), {
      authProvider: { token: async () => 'test-token' },
    });
    const client = new Client({ name: 'http-test', version: '1.0.0' });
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
      expect(result.structuredContent).toMatchObject({ transport: 'http' });
    } finally {
      await client.close();
    }
  });
});
