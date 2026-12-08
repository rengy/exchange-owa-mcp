export type ErrorCode =
  | 'INVALID_ARGUMENT'
  | 'CONFIG_ERROR'
  | 'AUTH_FAILED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'FOLDER_NOT_FOUND'
  | 'INVALID_MESSAGE_ID'
  | 'THROTTLED'
  | 'TIMEOUT'
  | 'ATTACHMENT_TOO_LARGE'
  | 'ATTACHMENT_PATH_DENIED'
  | 'RECIPIENT_DOMAIN_DENIED'
  | 'UPSTREAM_ERROR';

export class ExchangeError extends Error {
  readonly code: ErrorCode;
  readonly hint?: string;
  readonly retryable: boolean;

  constructor(code: ErrorCode, message: string, hint?: string, retryable = false) {
    super(message);
    this.name = 'ExchangeError';
    this.code = code;
    this.hint = hint;
    this.retryable = retryable;
  }
}
