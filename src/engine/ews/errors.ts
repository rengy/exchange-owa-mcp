import { type ErrorCode, ExchangeError } from '../errors.js';

interface ErrorRule {
  pattern: RegExp;
  code: ErrorCode;
  hint: string;
  retryable: boolean;
}

const RULES: ErrorRule[] = [
  {
    pattern: /invalid credentials|unauthorized|401/i,
    code: 'AUTH_FAILED',
    hint: '检查 EWS_MCP_USERNAME（DOMAIN\\user 走 NTLM）与 EWS_MCP_PASSWORD',
    retryable: false,
  },
  {
    pattern: /access is denied|accessdenied|forbidden|403/i,
    code: 'FORBIDDEN',
    hint: '账号无权访问该邮件或文件夹',
    retryable: false,
  },
  {
    pattern: /folder not found|foldernotfound/i,
    code: 'FOLDER_NOT_FOUND',
    hint: '用 list_folders 确认文件夹路径',
    retryable: false,
  },
  {
    pattern: /item not found|itemnotfound|not found|找不到指定的对象|找不到该项目/i,
    code: 'NOT_FOUND',
    hint: '邮件可能已被移动或删除；用 list_emails 重新获取 message_id',
    retryable: false,
  },
  {
    pattern: /invalid id|malformed/i,
    code: 'INVALID_MESSAGE_ID',
    hint: 'message_id 不合法，请勿自行拼接',
    retryable: false,
  },
  {
    pattern: /invalid recipient|invalid.*mailbox/i,
    code: 'INVALID_ARGUMENT',
    hint: '用 resolve_recipients 先解析收件人地址',
    retryable: false,
  },
  {
    pattern: /server busy|service unavailable|503|throttl/i,
    code: 'THROTTLED',
    hint: 'Exchange 限流，稍后重试',
    retryable: true,
  },
  {
    pattern: /timeout|timed out|ETIMEDOUT/i,
    code: 'TIMEOUT',
    hint: '网络或 Exchange 响应超时',
    retryable: true,
  },
  {
    pattern: /attachment.*(size|large)|size.*attachment/i,
    code: 'ATTACHMENT_TOO_LARGE',
    hint: '附件超过服务器或配置限制',
    retryable: false,
  },
  {
    pattern: /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET/i,
    code: 'UPSTREAM_ERROR',
    hint: '检查网络、EWS 地址与代理设置',
    retryable: true,
  },
];

export function mapEwsError(error: unknown): ExchangeError {
  if (error instanceof ExchangeError) return error;
  const raw = error instanceof Error ? error.message : String(error);
  const message = (raw.split('\n')[0] ?? raw).replace(/^Error:\s*/, '').slice(0, 300);
  for (const rule of RULES) {
    if (rule.pattern.test(message)) {
      return new ExchangeError(rule.code, message, rule.hint, rule.retryable);
    }
  }
  return new ExchangeError('UPSTREAM_ERROR', message, '设置 EWS_MCP_LOG_LEVEL=debug 查看 EWS 细节', false);
}
