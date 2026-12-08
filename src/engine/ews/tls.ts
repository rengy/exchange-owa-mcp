import { existsSync, readFileSync } from 'node:fs';
import * as tls from 'node:tls';
import { expandHome } from '../../config/secrets.js';
import { ExchangeError } from '../errors.js';

export type CaSource = 'file' | 'system' | 'bundled' | 'bundle-file' | 'none';

export interface CaMaterial {
  ca?: string[];
  source: CaSource;
  count: number;
}

const PEM_CERT_PATTERN = /-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g;

/** Common OS CA bundle locations, used when the runtime lacks `tls.getCACertificates`. */
const BUNDLE_FILES = [
  '/etc/ssl/certs/ca-certificates.crt', // Debian / Ubuntu
  '/etc/pki/tls/certs/ca-bundle.crt', // RHEL / CentOS
  '/etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem', // Fedora
  '/etc/ssl/ca-bundle.pem', // SUSE
  '/etc/ssl/cert.pem', // Alpine / macOS
];

function splitPem(pem: string): string[] {
  return pem.match(PEM_CERT_PATTERN) ?? [];
}

function getSystemCa(): { certs: string[]; source: CaSource } | undefined {
  const getter = (
    tls as unknown as {
      getCACertificates?: (type: 'default' | 'system' | 'bundled' | 'extra') => string[];
    }
  ).getCACertificates;
  if (typeof getter !== 'function') return undefined;
  try {
    const system = getter('system');
    const bundled = getter('default');
    let extra: string[] = [];
    try {
      extra = getter('extra');
    } catch {
      extra = [];
    }
    const merged = [...new Set([...system, ...bundled, ...extra])];
    if (merged.length === 0) return undefined;
    return { certs: merged, source: system.length > 0 ? 'system' : 'bundled' };
  } catch {
    return undefined;
  }
}

/**
 * Resolve the trust anchors for the EWS HTTPS agent.
 *
 * Priority:
 *  1. explicit `EWS_MCP_CA_FILE`;
 *  2. system store + Node bundled roots + NODE_EXTRA_CA_CERTS (`tls.getCACertificates`, Node >= 22.15);
 *  3. well-known OS bundle files;
 *  4. none (Node defaults).
 */
export function loadCaMaterial(caFile?: string): CaMaterial {
  if (caFile) {
    try {
      const pem = readFileSync(expandHome(caFile), 'utf8');
      const certs = splitPem(pem);
      if (certs.length === 0) {
        throw new Error('文件中没有 PEM 证书');
      }
      return { ca: certs, source: 'file', count: certs.length };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new ExchangeError(
        'CONFIG_ERROR',
        `无法读取 CA 文件：${caFile}（${message}）`,
        '检查 EWS_MCP_CA_FILE 路径、文件权限，以及内容是否为 PEM 格式',
      );
    }
  }

  const system = getSystemCa();
  if (system) {
    return { ca: system.certs, source: system.source, count: system.certs.length };
  }

  // Only Linux has a well-known OpenSSL bundle that is a superset of the Node roots.
  // On macOS `/etc/ssl/cert.pem` excludes Keychain roots, and Windows has no bundle file,
  // so falling back there would *replace* Node's default trust store and make things worse.
  if (process.platform === 'linux') {
    for (const file of BUNDLE_FILES) {
      if (!existsSync(file)) continue;
      try {
        const certs = [...splitPem(readFileSync(file, 'utf8'))];
        const extraFile = process.env.NODE_EXTRA_CA_CERTS;
        if (extraFile && existsSync(extraFile)) {
          certs.push(...splitPem(readFileSync(extraFile, 'utf8')));
        }
        if (certs.length > 0) return { ca: certs, source: 'bundle-file', count: certs.length };
      } catch {
        // try the next candidate
      }
    }
  }

  return { source: 'none', count: 0 };
}
