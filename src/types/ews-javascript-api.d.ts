declare module 'ews-javascript-api' {
  export const ExchangeVersion: Record<string, number>;
  export const WellKnownFolderName: Record<string, number>;

  export class Uri {
    constructor(url: string);
    ToString(): string;
  }

  export class WebCredentials {
    constructor(username: string, password: string, domain?: string);
  }

  export class FolderView {
    constructor(pageSize: number);
  }

  export class ExchangeService {
    constructor(version?: number);
    Credentials: unknown;
    Url: unknown;
    FindFolders(folder: unknown, view: unknown): Promise<unknown>;
  }

  export const ConfigurationApi: {
    ConfigureXHR(api: unknown): void;
  };

  const ews: Record<string, unknown>;
  export default ews;
}

declare module '@ewsjs/xhr' {
  export class XhrApi {
    constructor(options?: { httpsAgent?: unknown; gzip?: boolean; rejectUnauthorized?: boolean });
    useProxy(url: string, username?: string, password?: string): XhrApi;
  }
}
