import { Agent } from 'node:https';
import type { AppConfig } from '../../config/schema.js';
import { ExchangeError } from '../errors.js';
import { loadCaMaterial } from './tls.js';

export interface EwsProbeResult {
  latencyMs: number;
  ewsVersion: string;
  foldersProbed: string[];
  tls: {
    mode: 'default' | 'compat';
    verify: boolean;
    caSource: 'file' | 'system' | 'bundled' | 'bundle-file' | 'none';
    caCount: number;
  };
}

interface EwsModule {
  ExchangeVersion: Record<string, number>;
  WellKnownFolderName: Record<string, number>;
  Uri: new (url: string) => unknown;
  WebCredentials: new (username: string, password: string) => unknown;
  FolderView: new (pageSize: number) => unknown;
  ExchangeService: new (
    version?: number,
  ) => {
    Credentials: unknown;
    Url: unknown;
    FindFolders(folder: unknown, view: unknown): Promise<unknown>;
  };
  ConfigurationApi: { ConfigureXHR(api: unknown): void };
}

async function loadEws(): Promise<EwsModule> {
  const mod: unknown = await import('ews-javascript-api');
  const candidate = mod as { default?: EwsModule } & EwsModule;
  return candidate.default ?? candidate;
}

type XhrConstructor = new (options: unknown) => { useProxy(url: string): unknown };

async function loadXhrApi(): Promise<XhrConstructor> {
  const mod = (await import('@ewsjs/xhr')) as unknown as {
    XhrApi?: XhrConstructor;
    default?: { XhrApi?: XhrConstructor };
  };
  const Xhr = mod.XhrApi ?? mod.default?.XhrApi;
  if (!Xhr) throw new ExchangeError('CONFIG_ERROR', '无法加载 @ewsjs/xhr 的 XhrApi');
  return Xhr;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(
          new ExchangeError(
            'TIMEOUT',
            `EWS 请求超时（${timeoutMs}ms）`,
            '检查网络，或调大 EWS_MCP_TIMEOUT_MS',
            true,
          ),
        );
      }, timeoutMs);
    });
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function mapProbeError(error: unknown): ExchangeError {
  if (error instanceof ExchangeError) return error;
  const raw = error instanceof Error ? error.message : String(error);
  const message = (raw.split('\n')[0] ?? raw).replace(/^Error:\s*/, '').slice(0, 300);
  const status =
    (error as { statusCode?: number; status?: number })?.statusCode ?? (error as { status?: number })?.status;
  if (status === 401 || /invalid credentials|unauthorized|401/i.test(message)) {
    return new ExchangeError(
      'AUTH_FAILED',
      message,
      '检查 EWS_MCP_USERNAME（DOMAIN\\user 走 NTLM）与 EWS_MCP_PASSWORD',
    );
  }
  if (/unable to verify|self[- ]signed|CERT_|UNABLE_TO_VERIFY|ERR_TLS|SSL routines/i.test(message)) {
    return new ExchangeError(
      'UPSTREAM_ERROR',
      message,
      '证书校验失败：用 EWS_MCP_CA_FILE 指向企业根证书；确无 CA 时可临时 EWS_MCP_VERIFY_SSL=false（不推荐长期使用）',
      false,
    );
  }
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET/i.test(message)) {
    return new ExchangeError('UPSTREAM_ERROR', message, '检查网络、EWS 地址与代理设置', true);
  }
  if (/timeout|ETIMEDOUT/i.test(message)) {
    return new ExchangeError('TIMEOUT', message, '网络或 Exchange 响应超时', true);
  }
  return new ExchangeError(
    'UPSTREAM_ERROR',
    message,
    '设置 EWS_MCP_LOG_LEVEL=debug 查看 EWS 请求细节',
    false,
  );
}

/**
 * Minimal connectivity probe: authenticate and read one inbox folder.
 * Kept deliberately small so that M1 can validate the EWS stack end to end.
 */
export async function probeEws(config: AppConfig, timeoutMs = config.timeoutMs): Promise<EwsProbeResult> {
  const ews = await loadEws();
  const XhrApi = await loadXhrApi();

  const caMaterial = loadCaMaterial(config.ews.caFile);
  const tlsOptions =
    config.ews.tlsMode === 'compat'
      ? { minVersion: 'TLSv1' as const, maxVersion: 'TLSv1.2' as const, ciphers: 'DEFAULT@SECLEVEL=0' }
      : { minVersion: 'TLSv1.2' as const };

  const agent = new Agent({
    keepAlive: true,
    rejectUnauthorized: config.ews.verifySsl,
    ...tlsOptions,
    ...(caMaterial.ca ? { ca: caMaterial.ca } : {}),
  });

  const xhr = new XhrApi({ httpsAgent: agent, gzip: true });
  if (config.ews.httpsProxy) {
    xhr.useProxy(config.ews.httpsProxy);
  }
  ews.ConfigurationApi.ConfigureXHR(xhr);

  const version = ews.ExchangeVersion[config.ews.ewsVersion] ?? ews.ExchangeVersion.Exchange2013_SP1;
  const service = new ews.ExchangeService(version);
  service.Credentials = new ews.WebCredentials(config.ews.username, config.ews.password);
  service.Url = new ews.Uri(config.ews.serverUrl);

  const startedAt = performance.now();
  try {
    await withTimeout(service.FindFolders(ews.WellKnownFolderName.Inbox, new ews.FolderView(1)), timeoutMs);
  } catch (error) {
    const mapped = mapProbeError(error);
    if (mapped.hint?.includes('证书校验失败')) {
      throw new ExchangeError(
        mapped.code,
        mapped.message,
        `${mapped.hint}（当前 CA 来源：${caMaterial.source}，共 ${caMaterial.count} 张）`,
        mapped.retryable,
      );
    }
    throw mapped;
  }

  return {
    latencyMs: Math.round(performance.now() - startedAt),
    ewsVersion: config.ews.ewsVersion,
    foldersProbed: ['inbox'],
    tls: {
      mode: config.ews.tlsMode,
      verify: config.ews.verifySsl,
      caSource: caMaterial.source,
      caCount: caMaterial.count,
    },
  };
}
