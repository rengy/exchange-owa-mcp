import { Agent } from 'node:https';
import type { AppConfig } from '../../config/schema.js';
import { ExchangeError } from '../errors.js';
import { mapEwsError } from './errors.js';
import { loadCaMaterial } from './tls.js';
import { type EwsModule, type EwsService, loadEwsModule, loadXhrConstructor } from './types.js';

export interface EwsHandle {
  ews: EwsModule;
  service: EwsService;
}

let xhrConfigured = false;
let responseTimeZonePatched = false;

/**
 * `CreateResponseObjectRequest` (CreateReply/CreateForward) does not emit the TimeZoneContext
 * header by default, so Exchange renders the quoted original date in UTC. Emitting the header
 * makes the quote use the same local time as Outlook/exchangelib.
 */
function patchResponseTimeZone(ews: EwsModule): void {
  if (responseTimeZonePatched) return;
  const ctor = ews.CreateResponseObjectRequest;
  if (ctor?.prototype) {
    Object.defineProperty(ctor.prototype, 'EmitTimeZoneHeader', {
      configurable: true,
      get: () => true,
    });
    responseTimeZonePatched = true;
  }
}

function buildTlsOptions(config: AppConfig): Record<string, unknown> {
  return config.ews.tlsMode === 'compat'
    ? { minVersion: 'TLSv1', maxVersion: 'TLSv1.2', ciphers: 'DEFAULT@SECLEVEL=0' }
    : { minVersion: 'TLSv1.2' };
}

export class EwsConnection {
  private handlePromise?: Promise<EwsHandle>;

  constructor(private readonly config: AppConfig) {}

  get(): Promise<EwsHandle> {
    if (!this.handlePromise) {
      this.handlePromise = this.create().catch((error: unknown) => {
        this.handlePromise = undefined;
        throw mapEwsError(error);
      });
    }
    return this.handlePromise;
  }

  private async create(): Promise<EwsHandle> {
    const ews = await loadEwsModule();
    patchResponseTimeZone(ews);
    const XhrApi = await loadXhrConstructor();

    if (!xhrConfigured) {
      const caMaterial = loadCaMaterial(this.config.ews.caFile);
      const agent = new Agent({
        keepAlive: true,
        rejectUnauthorized: this.config.ews.verifySsl,
        ...buildTlsOptions(this.config),
        ...(caMaterial.ca ? { ca: caMaterial.ca } : {}),
      });
      const xhr = new XhrApi({ httpsAgent: agent, gzip: true });
      if (this.config.ews.httpsProxy) xhr.useProxy(this.config.ews.httpsProxy);
      ews.ConfigurationApi.ConfigureXHR(xhr);
      xhrConfigured = true;
    }

    const version = ews.ExchangeVersion[this.config.ews.ewsVersion] ?? ews.ExchangeVersion.Exchange2013_SP1;
    const service = new ews.ExchangeService(version);
    service.Credentials = new ews.WebCredentials(this.config.ews.username, this.config.ews.password);
    service.Url = new ews.Uri(this.config.ews.serverUrl);
    return { ews, service };
  }
}

export async function withEwsTimeout<T>(promise: Promise<T>, timeoutMs: number, hint: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new ExchangeError('TIMEOUT', `EWS 请求超时（${timeoutMs}ms）`, hint, true));
      }, timeoutMs);
    });
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
