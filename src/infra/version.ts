import { readFileSync } from 'node:fs';

interface PackageJson {
  version?: string;
}

function readVersion(): string {
  try {
    const raw = readFileSync(new URL('../../package.json', import.meta.url), 'utf8');
    const pkg = JSON.parse(raw) as PackageJson;
    return pkg.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export const SERVER_NAME = 'exchange-owa-mcp';
export const VERSION = readVersion();
