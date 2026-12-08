import { describe, expect, it } from 'vitest';
import { type AppConfig, appConfigSchema } from '../../src/config/schema.js';
import { selectTools, toolManifest } from '../../src/tools/registry.js';

function makeConfig(overrides: Partial<AppConfig['tools']> = {}): AppConfig {
  const config = appConfigSchema.parse({
    ews: {
      serverUrl: 'https://owa.example.com/EWS/Exchange.asmx',
      username: 'CORP\\user',
      email: 'user@example.com',
      password: 'secret',
    },
  });
  config.tools = { ...config.tools, ...overrides };
  return config;
}

describe('tool selection', () => {
  it('registers discovery tools in read-only mode', () => {
    const names = selectTools(makeConfig({ mode: 'read-only' })).map((tool) => tool.name);
    expect(names).toEqual([
      'list_emails',
      'get_email',
      'list_folders',
      'resolve_recipients',
      'get_account_info',
      'test_connection',
      'download_attachment',
    ]);
  });

  it('filters by toolset', () => {
    const core = selectTools(makeConfig({ toolsets: ['core'] })).map((tool) => tool.name);
    expect(core).toEqual([
      'list_emails',
      'get_email',
      'send_email',
      'send_reply',
      'send_forward',
      'update_draft',
      'send_draft',
    ]);
    expect(selectTools(makeConfig({ toolsets: ['attachments'] })).map((tool) => tool.name)).toEqual([
      'download_attachment',
    ]);
  });

  it('keeps read-only tools available in full mode', () => {
    const names = selectTools(makeConfig({ mode: 'full' })).map((tool) => tool.name);
    expect(names).toContain('list_emails');
    expect(names).toContain('download_attachment');
    expect(names).toContain('delete_emails');
  });

  it('exposes all 19 tools in full mode with every toolset', () => {
    const names = selectTools(
      makeConfig({ mode: 'full', toolsets: ['core', 'discovery', 'attachments', 'mailbox'] }),
    ).map((tool) => tool.name);
    expect(names).toHaveLength(19);
    expect(names).toContain('download_attachment');
    expect(names).toContain('delete_emails');
    expect(names).toContain('empty_folder');
  });

  it('emits a stable manifest', () => {
    const manifest = toolManifest(makeConfig());
    expect(manifest).toHaveLength(12);
    expect(manifest[0]).toMatchObject({
      name: 'list_emails',
      toolset: 'core',
      minMode: 'read-only',
      annotations: { readOnlyHint: true },
    });
  });
});
