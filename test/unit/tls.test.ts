import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ExchangeError } from '../../src/engine/errors.js';
import { loadCaMaterial } from '../../src/engine/ews/tls.js';

const FAKE_PEM = [
  '-----BEGIN CERTIFICATE-----',
  'MIIBfakecertone',
  '-----END CERTIFICATE-----',
  '-----BEGIN CERTIFICATE-----',
  'MIIBfakecerttwo',
  '-----END CERTIFICATE-----',
].join('\n');

function tempFile(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'exchange-owa-mcp-ca-'));
  const file = join(dir, 'ca.pem');
  writeFileSync(file, content, 'utf8');
  return file;
}

describe('loadCaMaterial', () => {
  it('reads an explicit CA file and counts the certificates', () => {
    const material = loadCaMaterial(tempFile(FAKE_PEM));
    expect(material.source).toBe('file');
    expect(material.count).toBe(2);
    expect(material.ca).toHaveLength(2);
  });

  it('rejects a file without PEM certificates', () => {
    expect(() => loadCaMaterial(tempFile('not a certificate'))).toThrow(ExchangeError);
  });

  it('rejects a missing CA file with a CONFIG_ERROR', () => {
    try {
      loadCaMaterial(join(tmpdir(), 'definitely-missing-ca.pem'));
      throw new Error('expected loadCaMaterial to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ExchangeError);
      expect((error as ExchangeError).code).toBe('CONFIG_ERROR');
    }
  });

  it('falls back to system or bundled roots when no file is configured', () => {
    const material = loadCaMaterial();
    expect(['system', 'bundled', 'bundle-file', 'none']).toContain(material.source);
    if (process.platform === 'linux') {
      expect(material.count).toBeGreaterThan(0);
    }
  });
});
