export const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];
export type LogFormat = 'json' | 'pretty';

const LEVEL_RANK: Record<LogLevel, number> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
};

export interface Logger {
  readonly level: LogLevel;
  trace(message: string, fields?: Record<string, unknown>): void;
  debug(message: string, fields?: Record<string, unknown>): void;
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
  child(fields: Record<string, unknown>): Logger;
}

export interface LoggerOptions {
  level: LogLevel;
  format: LogFormat;
  base?: Record<string, unknown>;
  sink?: (line: string) => void;
}

export function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && (LOG_LEVELS as readonly string[]).includes(value);
}

function stringifyField(value: unknown): string {
  if (typeof value === 'string') return value.includes(' ') ? JSON.stringify(value) : value;
  if (value instanceof Error) return JSON.stringify(value.message);
  return JSON.stringify(value);
}

function formatPretty(level: LogLevel, message: string, fields: Record<string, unknown>): string {
  const now = new Date();
  const time = now.toISOString().slice(11, 23);
  const suffix = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${stringifyField(value)}`)
    .join(' ');
  return `[${time}] ${level.toUpperCase().padEnd(5)} ${message}${suffix ? ` ${suffix}` : ''}`;
}

export function createLogger(options: LoggerOptions): Logger {
  const threshold = LEVEL_RANK[options.level];
  const sink = options.sink ?? ((line: string) => process.stderr.write(`${line}\n`));
  const base = options.base ?? {};

  const emit = (level: LogLevel, message: string, fields: Record<string, unknown> = {}): void => {
    if (LEVEL_RANK[level] < threshold) return;
    const merged = { ...base, ...fields };
    const line =
      options.format === 'pretty'
        ? formatPretty(level, message, merged)
        : JSON.stringify({ ts: new Date().toISOString(), level, msg: message, ...merged });
    sink(line);
  };

  const logger: Logger = {
    level: options.level,
    trace: (message, fields) => emit('trace', message, fields),
    debug: (message, fields) => emit('debug', message, fields),
    info: (message, fields) => emit('info', message, fields),
    warn: (message, fields) => emit('warn', message, fields),
    error: (message, fields) => emit('error', message, fields),
    child: (fields) =>
      createLogger({
        ...options,
        base: { ...base, ...fields },
      }),
  };
  return logger;
}

/** Logger that discards everything; handy in tests. */
export function silentLogger(): Logger {
  const noop = (): void => undefined;
  return {
    level: 'error',
    trace: noop,
    debug: noop,
    info: noop,
    warn: noop,
    error: noop,
    child: () => silentLogger(),
  };
}
