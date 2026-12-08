import type { CallToolResult } from '@modelcontextprotocol/server';
import type { ErrorCode } from '../../engine/errors.js';

export function ok(text: string, structuredContent?: Record<string, unknown>): CallToolResult {
  const result: CallToolResult = { content: [{ type: 'text', text }] };
  if (structuredContent) result.structuredContent = structuredContent;
  return result;
}

export function fail(code: ErrorCode, message: string, hint?: string, retryable = false): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: `${message}（${code}）` }],
    structuredContent: {
      error: {
        code,
        message,
        hint: hint ?? '',
        retryable,
      },
    },
  };
}
