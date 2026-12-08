import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ZodError } from 'zod';
import type { CliOptions } from '../cli.js';
import {
  type AppConfig,
  appConfigSchema,
  type ConfigProblem,
  configProblems,
  normalizeEwsUrl,
  TOOLSETS,
  type Toolset,
} from './schema.js';
import { expandHome, isRecord, readSecretFile } from './secrets.js';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export interface LoadedConfig {
  config: AppConfig;
  problems: ConfigProblem[];
  sources: {
    configFile: string | null;
    envKeys: string[];
  };
}

export interface LoadOptions {
  requireCredentials: boolean;
}

export function defaultConfigPath(): string {
  if (process.platform === 'win32') {
    return join(process.env.APPDATA ?? homedir(), 'exchange-owa-mcp', 'config.json');
  }
  const base = process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config');
  return join(base, 'exchange-owa-mcp', 'config.json');
}

function setIf(target: Record<string, unknown>, key: string, value: unknown): void {
  if (value !== undefined) target[key] = value;
}

function envBool(env: NodeJS.ProcessEnv, name: string): boolean | undefined {
  const raw = env[name];
  if (raw === undefined) return undefined;
  const value = raw.trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(value)) return true;
  if (['false', '0', 'no', 'off'].includes(value)) return false;
  throw new ConfigError(`环境变量 ${name} 需要布尔值（true/false），收到：${raw}`);
}

function envInt(env: NodeJS.ProcessEnv, name: string, min: number, max: number): number | undefined {
  const raw = env[name];
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ConfigError(`环境变量 ${name} 需要 ${min}..${max} 的整数，收到：${raw}`);
  }
  return value;
}

function envList(env: NodeJS.ProcessEnv, name: string): string[] | undefined {
  const raw = env[name];
  if (raw === undefined) return undefined;
  const items = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items;
}

function parseToolsets(raw: string[] | undefined): Toolset[] | undefined {
  if (!raw || raw.length === 0) return undefined;
  const items = raw
    .flatMap((item) => item.split(','))
    .map((item) => item.trim())
    .filter(Boolean);
  for (const item of items) {
    if (!(TOOLSETS as readonly string[]).includes(item)) {
      throw new ConfigError(`toolsets 取值非法：${item}（可选：${TOOLSETS.join(' / ')}）`);
    }
  }
  return items as Toolset[];
}

function formatZodError(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      return `${path}: ${issue.message}`;
    })
    .join('; ');
}

function readConfigFile(path: string, explicit: boolean): Record<string, unknown> {
  if (!existsSync(path)) {
    if (explicit) throw new ConfigError(`配置文件不存在：${path}`);
    return {};
  }
  const raw = readFileSync(path, 'utf8');
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) throw new ConfigError(`配置文件必须是 JSON 对象：${path}`);
    return parsed;
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new ConfigError(`配置文件解析失败：${path}（${message}）`);
  }
}

export async function loadConfig(
  cli: CliOptions,
  options: LoadOptions,
  env: NodeJS.ProcessEnv = process.env,
): Promise<LoadedConfig> {
  const explicitPath = cli.config ?? env.EWS_MCP_CONFIG;
  const configFile = explicitPath ? expandHome(explicitPath) : defaultConfigPath();
  const fileRaw = readConfigFile(configFile, Boolean(explicitPath));

  const fileEws = isRecord(fileRaw.ews) ? fileRaw.ews : {};
  const fileHttp = isRecord(fileRaw.http) ? fileRaw.http : {};
  const fileTools = isRecord(fileRaw.tools) ? fileRaw.tools : {};
  const fileAttachments = isRecord(fileRaw.attachments) ? fileRaw.attachments : {};
  const fileSend = isRecord(fileRaw.send) ? fileRaw.send : {};
  const fileLog = isRecord(fileRaw.log) ? fileRaw.log : {};

  const envKeys = new Set<string>();
  const track = (name: string): string | undefined => {
    const value = env[name];
    if (value !== undefined) envKeys.add(name);
    return value;
  };

  // ── ews: file < env < cli ─────────────────────────────────────────────
  const ews: Record<string, unknown> = { ...fileEws };
  setIf(ews, 'serverUrl', track('EWS_MCP_SERVER_URL'));
  setIf(ews, 'username', track('EWS_MCP_USERNAME'));
  setIf(ews, 'email', track('EWS_MCP_EMAIL'));
  setIf(ews, 'password', track('EWS_MCP_PASSWORD'));
  setIf(ews, 'authType', track('EWS_MCP_AUTH_TYPE'));
  setIf(ews, 'tlsMode', track('EWS_MCP_TLS_MODE'));
  setIf(ews, 'verifySsl', envBool(env, 'EWS_MCP_VERIFY_SSL'));
  setIf(ews, 'caFile', track('EWS_MCP_CA_FILE'));
  setIf(ews, 'ewsVersion', track('EWS_MCP_EWS_VERSION'));
  setIf(ews, 'httpsProxy', track('EWS_MCP_HTTPS_PROXY'));
  setIf(ews, 'noProxy', track('EWS_MCP_NO_PROXY'));

  setIf(ews, 'serverUrl', cli.serverUrl);
  setIf(ews, 'username', cli.username);
  setIf(ews, 'email', cli.email);
  setIf(ews, 'password', cli.password);
  setIf(ews, 'tlsMode', cli.tlsMode);
  setIf(ews, 'caFile', cli.caFile);
  if (cli.verifySsl === false) ews.verifySsl = false;

  // ── http ─────────────────────────────────────────────────────────────
  const http: Record<string, unknown> = { ...fileHttp };
  setIf(http, 'host', track('EWS_MCP_HOST'));
  setIf(http, 'port', envInt(env, 'EWS_MCP_PORT', 1, 65535));
  setIf(http, 'path', track('EWS_MCP_PATH'));
  setIf(http, 'authToken', track('EWS_MCP_AUTH_TOKEN'));
  setIf(http, 'allowedHosts', envList(env, 'EWS_MCP_ALLOWED_HOSTS'));
  setIf(http, 'corsOrigins', envList(env, 'EWS_MCP_CORS_ORIGINS'));
  setIf(http, 'trustProxy', envBool(env, 'EWS_MCP_TRUST_PROXY'));

  setIf(http, 'host', cli.host);
  setIf(http, 'port', cli.port);
  setIf(http, 'path', cli.path);
  if (cli.authToken !== undefined) http.authToken = cli.authToken;
  if (cli.authTokenEnv !== undefined) {
    const token = env[cli.authTokenEnv];
    if (token === undefined || token === '') {
      throw new ConfigError(`--auth-token-env 指向的环境变量不存在或为空：${cli.authTokenEnv}`);
    }
    envKeys.add(cli.authTokenEnv);
    http.authToken = token;
  }
  setIf(http, 'allowedHosts', cli.allowedHosts);
  setIf(http, 'corsOrigins', cli.corsOrigins);
  setIf(http, 'trustProxy', cli.trustProxy);

  // ── tools ────────────────────────────────────────────────────────────
  const tools: Record<string, unknown> = { ...fileTools };
  setIf(tools, 'mode', track('EWS_MCP_MODE'));
  setIf(tools, 'toolsets', parseToolsets(envList(env, 'EWS_MCP_TOOLSETS')));
  setIf(tools, 'mode', cli.mode);
  setIf(tools, 'toolsets', cli.toolsets);

  // ── attachments / send / log ─────────────────────────────────────────
  const attachments: Record<string, unknown> = { ...fileAttachments };
  setIf(attachments, 'maxMb', envInt(env, 'EWS_MCP_MAX_ATTACHMENT_MB', 1, 200));
  setIf(attachments, 'downloadDir', track('EWS_MCP_DOWNLOAD_DIR'));
  setIf(attachments, 'allowedUploadDirs', envList(env, 'EWS_MCP_ALLOWED_UPLOAD_DIRS'));
  setIf(attachments, 'maxMb', cli.maxAttachmentMb);
  setIf(attachments, 'downloadDir', cli.downloadDir);
  setIf(attachments, 'allowedUploadDirs', cli.allowedUploadDirs);

  const send: Record<string, unknown> = { ...fileSend };
  setIf(send, 'allowedRecipientDomains', envList(env, 'EWS_MCP_ALLOWED_RECIPIENT_DOMAINS'));
  setIf(send, 'maxRecipients', envInt(env, 'EWS_MCP_MAX_RECIPIENTS', 1, 1000));
  setIf(send, 'confirm', track('EWS_MCP_SEND_CONFIRM'));

  const log: Record<string, unknown> = { ...fileLog };
  setIf(log, 'level', track('EWS_MCP_LOG_LEVEL'));
  setIf(log, 'format', track('EWS_MCP_LOG_FORMAT'));
  setIf(log, 'level', cli.logLevel);
  setIf(log, 'format', cli.logFormat);

  const raw: Record<string, unknown> = {
    ...fileRaw,
    ews,
    http,
    tools,
    attachments,
    send,
    log,
    transport: cli.transport ?? track('EWS_MCP_TRANSPORT') ?? fileRaw.transport,
    timezone: cli.timezone ?? track('EWS_MCP_TIMEZONE') ?? fileRaw.timezone,
    timeoutMs: cli.timeoutMs ?? envInt(env, 'EWS_MCP_TIMEOUT_MS', 1000, 600_000) ?? fileRaw.timeoutMs,
    concurrency: cli.concurrency ?? envInt(env, 'EWS_MCP_CONCURRENCY', 1, 32) ?? fileRaw.concurrency,
  };

  let config: AppConfig;
  try {
    config = appConfigSchema.parse(raw);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new ConfigError(`配置校验失败：${formatZodError(error)}`);
    }
    throw error;
  }

  // 路径必须以 / 开头（配置文件里可能漏写）
  if (!config.http.path.startsWith('/')) config.http.path = `/${config.http.path}`;

  // 密码来源：passwordEnv / passwordFile
  if (!config.ews.password && config.ews.passwordEnv) {
    const value = env[config.ews.passwordEnv];
    if (value) {
      config.ews.password = value;
      envKeys.add(config.ews.passwordEnv);
    }
  }
  if (!config.ews.password && config.ews.passwordFile) {
    config.ews.password = readSecretFile(config.ews.passwordFile);
  }

  if (config.ews.serverUrl) {
    config.ews.serverUrl = normalizeEwsUrl(config.ews.serverUrl);
  }

  // stdio 本地部署默认允许读取 ~ 与 cwd
  if (config.attachments.allowedUploadDirs.length === 0 && config.transport === 'stdio') {
    config.attachments.allowedUploadDirs = [homedir(), process.cwd()];
  }

  const problems = configProblems(config, {
    requireCredentials: options.requireCredentials,
    allowInsecureHttp: cli.allowInsecureHttp,
  });

  if (Object.hasOwn(fileRaw, 'accounts')) {
    problems.push({
      code: 'CONFIG_ERROR',
      message: 'v1 仅支持单账号，配置中不能出现 accounts',
      hint: '使用单个 account 配置；多账号会在 P2 版本提供',
    });
  }

  return {
    config,
    problems,
    sources: {
      configFile: existsSync(configFile) ? configFile : null,
      envKeys: [...envKeys].sort(),
    },
  };
}
