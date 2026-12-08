import { parseArgs } from 'node:util';
import {
  LOG_FORMATS,
  MODES,
  type Mode,
  TLS_MODES,
  TOOLSETS,
  type Toolset,
  TRANSPORTS,
} from './config/schema.js';

export class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliError';
  }
}

export interface CliOptions {
  help?: boolean;
  version?: boolean;
  dryRun?: boolean;
  printTools?: boolean;
  transport?: 'stdio' | 'http';
  host?: string;
  port?: number;
  path?: string;
  config?: string;
  toolsets?: Toolset[];
  mode?: Mode;
  logLevel?: string;
  logFormat?: 'json' | 'pretty';
  timezone?: string;
  timeoutMs?: number;
  concurrency?: number;
  authToken?: string;
  authTokenEnv?: string;
  allowedHosts?: string[];
  corsOrigins?: string[];
  maxAttachmentMb?: number;
  downloadDir?: string;
  allowedUploadDirs?: string[];
  serverUrl?: string;
  username?: string;
  email?: string;
  password?: string;
  tlsMode?: 'default' | 'compat';
  verifySsl?: boolean;
  caFile?: string;
  allowInsecureHttp?: boolean;
  trustProxy?: boolean;
}

function oneOf<T extends readonly string[]>(
  name: string,
  raw: string | undefined,
  allowed: T,
): T[number] | undefined {
  if (raw === undefined) return undefined;
  if (!allowed.includes(raw)) {
    throw new CliError(`--${name} 取值非法：${raw}（可选：${allowed.join(' / ')}）`);
  }
  return raw as T[number];
}

function intOption(name: string, raw: string | undefined, min: number, max: number): number | undefined {
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new CliError(`--${name} 需要 ${min}..${max} 的整数，收到：${raw}`);
  }
  return value;
}

function splitList(raw: string | undefined): string[] | undefined {
  if (raw === undefined) return undefined;
  const items = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function parseToolsets(raw: string[] | undefined): Toolset[] | undefined {
  if (!raw || raw.length === 0) return undefined;
  const items = raw
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.length === 0) return undefined;
  for (const item of items) {
    if (!(TOOLSETS as readonly string[]).includes(item)) {
      throw new CliError(`--toolsets 取值非法：${item}（可选：${TOOLSETS.join(' / ')}）`);
    }
  }
  return items as Toolset[];
}

export function parseCli(argv: string[]): CliOptions {
  let values: Record<string, unknown>;
  try {
    const parsed = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
        'dry-run': { type: 'boolean' },
        'print-tools': { type: 'boolean' },
        transport: { type: 'string' },
        host: { type: 'string' },
        port: { type: 'string' },
        path: { type: 'string' },
        config: { type: 'string' },
        toolsets: { type: 'string', multiple: true },
        mode: { type: 'string' },
        'log-level': { type: 'string' },
        'log-format': { type: 'string' },
        timezone: { type: 'string' },
        'timeout-ms': { type: 'string' },
        concurrency: { type: 'string' },
        'auth-token': { type: 'string' },
        'auth-token-env': { type: 'string' },
        'allowed-host': { type: 'string', multiple: true },
        'cors-origin': { type: 'string', multiple: true },
        'max-attachment-mb': { type: 'string' },
        'download-dir': { type: 'string' },
        'allowed-upload-dir': { type: 'string', multiple: true },
        'server-url': { type: 'string' },
        username: { type: 'string' },
        email: { type: 'string' },
        password: { type: 'string' },
        'tls-mode': { type: 'string' },
        'no-verify-ssl': { type: 'boolean' },
        'ca-file': { type: 'string' },
        'allow-insecure-http': { type: 'boolean' },
        'trust-proxy': { type: 'boolean' },
      },
    });
    values = parsed.values as Record<string, unknown>;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new CliError(`命令行参数解析失败：${message}（使用 --help 查看用法）`);
  }

  const cli: CliOptions = {
    help: values.help === true,
    version: values.version === true,
    dryRun: values['dry-run'] === true,
    printTools: values['print-tools'] === true,
    transport: oneOf('transport', values.transport as string | undefined, TRANSPORTS),
    host: values.host as string | undefined,
    port: intOption('port', values.port as string | undefined, 1, 65535),
    path: values.path as string | undefined,
    config: values.config as string | undefined,
    toolsets: parseToolsets(values.toolsets as string[] | undefined),
    mode: oneOf('mode', values.mode as string | undefined, MODES),
    logLevel: values['log-level'] as string | undefined,
    logFormat: oneOf('log-format', values['log-format'] as string | undefined, LOG_FORMATS),
    timezone: values.timezone as string | undefined,
    timeoutMs: intOption('timeout-ms', values['timeout-ms'] as string | undefined, 1000, 600_000),
    concurrency: intOption('concurrency', values.concurrency as string | undefined, 1, 32),
    authToken: values['auth-token'] as string | undefined,
    authTokenEnv: values['auth-token-env'] as string | undefined,
    allowedHosts: splitList((values['allowed-host'] as string[] | undefined)?.join(',')),
    corsOrigins: splitList((values['cors-origin'] as string[] | undefined)?.join(',')),
    maxAttachmentMb: intOption(
      'max-attachment-mb',
      values['max-attachment-mb'] as string | undefined,
      1,
      200,
    ),
    downloadDir: values['download-dir'] as string | undefined,
    allowedUploadDirs: splitList((values['allowed-upload-dir'] as string[] | undefined)?.join(',')),
    serverUrl: values['server-url'] as string | undefined,
    username: values.username as string | undefined,
    email: values.email as string | undefined,
    password: values.password as string | undefined,
    tlsMode: oneOf('tls-mode', values['tls-mode'] as string | undefined, TLS_MODES),
    verifySsl: values['no-verify-ssl'] === true ? false : undefined,
    caFile: values['ca-file'] as string | undefined,
    allowInsecureHttp: values['allow-insecure-http'] === true,
    trustProxy: values['trust-proxy'] === true,
  };

  return cli;
}

export function helpText(): string {
  return `exchange-owa-mcp — Exchange (EWS) MCP server

用法：
  exchange-owa-mcp [options]

传输：
  --transport <stdio|http>        传输方式（默认 stdio）
  --host <addr>                   HTTP 监听地址（默认 127.0.0.1）
  --port <n>                      HTTP 端口（默认 3000）
  --path <p>                      Streamable HTTP 路径（默认 /mcp）
  --auth-token <token>            Bearer 令牌（会出现在进程列表，建议用 --auth-token-env）
  --auth-token-env <VAR>          从环境变量读取 Bearer 令牌
  --allowed-host <host>           Host 白名单（可重复）
  --cors-origin <origin>          CORS 来源白名单（可重复）
  --allow-insecure-http           允许非回环监听且无令牌（仅受控内网）
  --trust-proxy                   信任 X-Forwarded-For

配置：
  --config <file>                 配置文件路径
  --toolsets <list>               工具分组，逗号分隔（core,discovery,attachments,mailbox）
  --mode <read-only|standard|full>
  --server-url / --username / --email / --password
  --tls-mode <default|compat>     TLS 模式
  --no-verify-ssl                 跳过证书校验（仅测试）
  --ca-file <pem>                 自定义 CA
  --timezone <iana>               默认 Asia/Shanghai
  --timeout-ms <n>                单次 EWS 调用超时（默认 30000）
  --concurrency <n>               单账号并发（默认 4）
  --max-attachment-mb <n>         附件上限（默认 25）
  --download-dir <dir>            附件下载目录
  --allowed-upload-dir <dir>      允许读取的附件目录（可重复）
  --log-level <level>             trace/debug/info/warn/error
  --log-format <json|pretty>

自检：
  --dry-run                       打印合并后的配置（密钥掩码）后退出
  --print-tools                   打印当前配置下的工具清单后退出
  -h, --help                      显示帮助
  -v, --version                   显示版本

环境变量统一使用 EWS_MCP_ 前缀，详见 README。
`;
}
