import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/load.js';
import { type AppConfig, normalizeEwsUrl } from '../../src/config/schema.js';

function tempConfig(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'exchange-owa-mcp-'));
  const file = join(dir, 'config.json');
  writeFileSync(file, content, 'utf8');
  return file;
}

const credentials = {
  EWS_MCP_SERVER_URL: 'owa.example.com',
  EWS_MCP_USERNAME: 'CORP\\user',
  EWS_MCP_EMAIL: 'user@example.com',
  EWS_MCP_PASSWORD: 'secret',
};

function envWith(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { ...overrides } as NodeJS.ProcessEnv;
}

describe('loadConfig', () => {
  it('applies defaults and normalizes the EWS URL', async () => {
    const loaded = await loadConfig(
      { config: tempConfig('{}') },
      { requireCredentials: true },
      envWith(credentials),
    );

    expect(loaded.problems).toEqual([]);
    const config = loaded.config;
    expect(config.transport).toBe('stdio');
    expect(config.ews.serverUrl).toBe('https://owa.example.com/EWS/Exchange.asmx');
    expect(config.http.port).toBe(3000);
    expect(config.http.path).toBe('/mcp');
    expect(config.tools.mode).toBe('standard');
    expect(config.tools.toolsets).toEqual(['core', 'discovery', 'attachments']);
    expect(config.ews.verifySsl).toBe(true);
    expect(config.timezone).toBe('Asia/Shanghai');
  });

  it('inverts EWS_MCP_VERIFY_SSL semantics', async () => {
    const loaded = await loadConfig(
      { config: tempConfig('{}') },
      { requireCredentials: true },
      envWith({ ...credentials, EWS_MCP_VERIFY_SSL: 'false' }),
    );
    expect(loaded.config.ews.verifySsl).toBe(false);
  });

  it('lets CLI flags win over environment variables', async () => {
    const loaded = await loadConfig(
      {
        config: tempConfig('{}'),
        mode: 'full',
        toolsets: ['mailbox'],
        port: 4010,
      },
      { requireCredentials: true },
      envWith({ ...credentials, EWS_MCP_MODE: 'read-only', EWS_MCP_TOOLSETS: 'core' }),
    );
    expect(loaded.config.tools.mode).toBe('full');
    expect(loaded.config.tools.toolsets).toEqual(['mailbox']);
    expect(loaded.config.http.port).toBe(4010);
  });

  it('reports missing credentials when required', async () => {
    const loaded = await loadConfig({ config: tempConfig('{}') }, { requireCredentials: true }, envWith());
    expect(loaded.problems.map((p) => p.code)).toEqual([
      'CONFIG_ERROR',
      'CONFIG_ERROR',
      'CONFIG_ERROR',
      'CONFIG_ERROR',
    ]);
  });

  it('rejects multi-account configuration', async () => {
    const loaded = await loadConfig(
      { config: tempConfig(JSON.stringify({ accounts: [{ email: 'a@example.com' }] })) },
      { requireCredentials: false },
      envWith(),
    );
    expect(loaded.problems.some((p) => p.message.includes('单账号'))).toBe(true);
  });

  it('rejects invalid numeric environment values', async () => {
    await expect(
      loadConfig(
        { config: tempConfig('{}') },
        { requireCredentials: true },
        envWith({ ...credentials, EWS_MCP_PORT: 'abc' }),
      ),
    ).rejects.toThrow(/EWS_MCP_PORT/);
  });

  it('requires a bearer token for non-loopback HTTP binds', async () => {
    const loaded = await loadConfig(
      { config: tempConfig('{}'), transport: 'http', host: '0.0.0.0', port: 3000 },
      { requireCredentials: true },
      envWith(credentials),
    );
    expect(loaded.problems.some((p) => p.message.includes('Bearer'))).toBe(true);
  });

  it('reads the password from passwordEnv', async () => {
    const loaded = await loadConfig(
      {
        config: tempConfig(
          JSON.stringify({ ews: { ...credentialsToConfig(), password: '', passwordEnv: 'MY_SECRET' } }),
        ),
      },
      { requireCredentials: true },
      envWith({ MY_SECRET: 'from-env' }),
    );
    expect(loaded.config.ews.password).toBe('from-env');
  });
});

function credentialsToConfig(): Partial<AppConfig['ews']> {
  return {
    serverUrl: 'https://owa.example.com/EWS/Exchange.asmx',
    username: 'CORP\\user',
    email: 'user@example.com',
  };
}

describe('normalizeEwsUrl', () => {
  it('adds the scheme and the default EWS path', () => {
    expect(normalizeEwsUrl('owa.example.com')).toBe('https://owa.example.com/EWS/Exchange.asmx');
    expect(normalizeEwsUrl('https://owa.example.com/')).toBe('https://owa.example.com/EWS/Exchange.asmx');
  });

  it('keeps an explicit EWS path', () => {
    expect(normalizeEwsUrl('https://owa.example.com/EWS/Exchange.asmx')).toBe(
      'https://owa.example.com/EWS/Exchange.asmx',
    );
  });
});
