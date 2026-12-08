const SECRET_KEY_PATTERN = /(password|passwd|token|secret|authorization|cookie|credential|api[_-]?key)/i;

/**
 * Recursively masks values whose key looks like a credential.
 * Used for logs and for `--dry-run` output.
 */
export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[truncated]';
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const isEmpty = item === '' || item === undefined || item === null;
      result[key] = SECRET_KEY_PATTERN.test(key) && !isEmpty ? '******' : redactValue(item, depth + 1);
    }
    return result;
  }
  return value;
}
