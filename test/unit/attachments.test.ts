import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type AppConfig, appConfigSchema } from '../../src/config/schema.js';
import { ExchangeError } from '../../src/engine/errors.js';
import { resolveAttachments } from '../../src/security/attachments.js';

function makeConfig(overrides: Partial<AppConfig['attachments']> = {}): AppConfig {
  const config = appConfigSchema.parse({
    ews: {
      serverUrl: 'https://owa.example.com/EWS/Exchange.asmx',
      username: 'CORP\\user',
      email: 'user@example.com',
      password: 'secret',
    },
  });
  config.attachments = { ...config.attachments, ...overrides };
  return config;
}

function expectCode(fn: () => unknown, code: string): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ExchangeError);
    expect((error as ExchangeError).code).toBe(code);
    return;
  }
  throw new Error(`expected ${code}`);
}

describe('resolveAttachments', () => {
  it('decodes base64 content and infers the MIME type', () => {
    const [file] = resolveAttachments(
      [{ contentBase64: Buffer.from('hello').toString('base64'), filename: 'note.txt' }],
      makeConfig(),
    );
    expect(file.filename).toBe('note.txt');
    expect(file.sizeBytes).toBe(5);
    expect(file.contentType).toBe('text/plain');
    expect(file.contentBase64).toBe(Buffer.from('hello').toString('base64'));
  });

  it('reads files inside an allowed directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'exchange-attach-'));
    const file = join(dir, 'report.csv');
    writeFileSync(file, 'a,b\n1,2\n');
    const [resolved] = resolveAttachments([{ path: file }], makeConfig({ allowedUploadDirs: [dir] }));
    expect(resolved.sizeBytes).toBe(8);
    expect(resolved.contentType).toContain('csv');
    expect(resolved.filename).toBe('report.csv');
  });

  it('rejects files outside the allowlist', () => {
    const allowed = mkdtempSync(join(tmpdir(), 'exchange-allowed-'));
    const other = mkdtempSync(join(tmpdir(), 'exchange-other-'));
    const file = join(other, 'secret.txt');
    writeFileSync(file, 'secret');
    expectCode(
      () => resolveAttachments([{ path: file }], makeConfig({ allowedUploadDirs: [allowed] })),
      'ATTACHMENT_PATH_DENIED',
    );
  });

  it('rejects invalid base64 and missing sources', () => {
    expectCode(
      () => resolveAttachments([{ contentBase64: '!!!not-base64!!!' }], makeConfig()),
      'INVALID_ARGUMENT',
    );
    expectCode(() => resolveAttachments([{}], makeConfig()), 'INVALID_ARGUMENT');
  });
});
