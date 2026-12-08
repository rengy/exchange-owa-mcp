import { z } from 'zod';

export const MODES = ['read-only', 'standard', 'full'] as const;
export type Mode = (typeof MODES)[number];

export const TOOLSETS = ['core', 'discovery', 'attachments', 'mailbox'] as const;
export type Toolset = (typeof TOOLSETS)[number];

export const AUTH_TYPES = ['auto', 'basic', 'ntlm', 'oauth'] as const;
export const TLS_MODES = ['default', 'compat'] as const;
export const LOG_FORMATS = ['json', 'pretty'] as const;
export const TRANSPORTS = ['stdio', 'http'] as const;

export type Transport = (typeof TRANSPORTS)[number];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export const ewsSectionSchema = z.object({
  serverUrl: z.string().default(''),
  username: z.string().default(''),
  email: z.string().default(''),
  password: z.string().default(''),
  passwordEnv: z.string().optional(),
  passwordFile: z.string().optional(),
  authType: z.enum(AUTH_TYPES).default('auto'),
  tlsMode: z.enum(TLS_MODES).default('default'),
  verifySsl: z.boolean().default(true),
  caFile: z.string().optional(),
  ewsVersion: z.string().default('Exchange2013_SP1'),
  httpsProxy: z.string().optional(),
  noProxy: z.string().optional(),
});

export const httpSectionSchema = z.object({
  host: z.string().default('127.0.0.1'),
  port: z.number().int().min(1).max(65535).default(3000),
  path: z.string().startsWith('/').default('/mcp'),
  authToken: z.string().default(''),
  allowedHosts: z.array(z.string()).default([]),
  corsOrigins: z.array(z.string()).default([]),
  trustProxy: z.boolean().default(false),
  maxBodyBytes: z
    .number()
    .int()
    .positive()
    .default(4 * 1024 * 1024),
});

export const toolsSectionSchema = z.object({
  mode: z.enum(MODES).default('standard'),
  toolsets: z.array(z.enum(TOOLSETS)).default(['core', 'discovery', 'attachments']),
});

export const attachmentsSectionSchema = z.object({
  maxMb: z.number().positive().default(25),
  downloadDir: z.string().default('~/Downloads/exchange-owa-mcp'),
  allowedUploadDirs: z.array(z.string()).default([]),
});

export const sendSectionSchema = z.object({
  allowedRecipientDomains: z.array(z.string()).default([]),
  maxRecipients: z.number().int().positive().default(100),
  confirm: z.enum(['off', 'elicit']).default('off'),
});

export const logSectionSchema = z.object({
  level: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
  format: z.enum(LOG_FORMATS).default('json'),
});

export const appConfigSchema = z.object({
  transport: z.enum(TRANSPORTS).default('stdio'),
  ews: ewsSectionSchema.prefault({}),
  http: httpSectionSchema.prefault({}),
  tools: toolsSectionSchema.prefault({}),
  attachments: attachmentsSectionSchema.prefault({}),
  send: sendSectionSchema.prefault({}),
  log: logSectionSchema.prefault({}),
  timezone: z.string().default('Asia/Shanghai'),
  timeoutMs: z.number().int().min(1000).max(600_000).default(30_000),
  concurrency: z.number().int().min(1).max(32).default(4),
});

export type AppConfig = z.infer<typeof appConfigSchema>;
export type EwsSection = z.infer<typeof ewsSectionSchema>;

export interface ConfigProblem {
  code: string;
  message: string;
  hint?: string;
}

export function normalizeEwsUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withScheme);
  if (!parsed.pathname || parsed.pathname === '/') {
    parsed.pathname = '/EWS/Exchange.asmx';
  }
  return parsed.toString();
}

function isLoopback(host: string): boolean {
  return LOOPBACK_HOSTS.has(host);
}

export interface ProblemOptions {
  requireCredentials: boolean;
  allowInsecureHttp?: boolean;
}

export function configProblems(config: AppConfig, options: ProblemOptions): ConfigProblem[] {
  const problems: ConfigProblem[] = [];

  if (options.requireCredentials) {
    if (!config.ews.serverUrl) {
      problems.push({
        code: 'CONFIG_ERROR',
        message: '缺少 EWS 服务器地址（EWS_MCP_SERVER_URL）',
        hint: '示例：https://owa.example.com/EWS/Exchange.asmx',
      });
    }
    if (!config.ews.username) {
      problems.push({
        code: 'CONFIG_ERROR',
        message: '缺少用户名（EWS_MCP_USERNAME）',
        hint: '域账号写成 DOMAIN\\user 会走 NTLM',
      });
    }
    if (!config.ews.email) {
      problems.push({ code: 'CONFIG_ERROR', message: '缺少邮箱地址（EWS_MCP_EMAIL）' });
    }
    if (!config.ews.password) {
      problems.push({
        code: 'CONFIG_ERROR',
        message: '缺少密码（EWS_MCP_PASSWORD / passwordEnv / passwordFile）',
      });
    }
  }

  if (config.ews.serverUrl) {
    try {
      const normalized = normalizeEwsUrl(config.ews.serverUrl);
      const url = new URL(normalized);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        problems.push({
          code: 'CONFIG_ERROR',
          message: `EWS 地址协议不受支持：${url.protocol}`,
          hint: '只支持 http/https',
        });
      }
    } catch {
      problems.push({
        code: 'CONFIG_ERROR',
        message: `EWS 地址无法解析：${config.ews.serverUrl}`,
        hint: '示例：https://owa.example.com/EWS/Exchange.asmx',
      });
    }
  }

  if (config.ews.email && !EMAIL_PATTERN.test(config.ews.email)) {
    problems.push({
      code: 'CONFIG_ERROR',
      message: `邮箱地址格式非法：${config.ews.email}`,
    });
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: config.timezone });
  } catch {
    problems.push({
      code: 'CONFIG_ERROR',
      message: `时区不受支持：${config.timezone}`,
      hint: '使用 IANA 时区名，如 Asia/Shanghai',
    });
  }

  if (
    config.transport === 'http' &&
    !isLoopback(config.http.host) &&
    !config.http.authToken &&
    !options.allowInsecureHttp
  ) {
    problems.push({
      code: 'CONFIG_ERROR',
      message: `HTTP 监听在非回环地址（${config.http.host}）但未配置 Bearer 令牌`,
      hint: '设置 EWS_MCP_AUTH_TOKEN，或仅监听 127.0.0.1；如确需无鉴权暴露，加 --allow-insecure-http',
    });
  }

  if (config.transport === 'http' && config.http.path === '/') {
    problems.push({
      code: 'CONFIG_ERROR',
      message: 'HTTP 路径不能为 /',
      hint: '默认 /mcp',
    });
  }

  return problems;
}
