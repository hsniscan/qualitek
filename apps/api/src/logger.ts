// Minimal structured logger: one JSON line per entry. No dependency, no console.
export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const
export type LogLevel = (typeof LOG_LEVELS)[number]

export type LogContext = Readonly<Record<string, unknown>>

export interface Logger {
  readonly debug: (message: string, context?: LogContext) => void
  readonly info: (message: string, context?: LogContext) => void
  readonly warn: (message: string, context?: LogContext) => void
  readonly error: (message: string, context?: LogContext) => void
}

export interface LoggerOptions {
  readonly level: LogLevel
  readonly write?: (line: string) => void
}

const defaultWrite = (line: string): void => {
  process.stdout.write(line)
}

export function createLogger({ level, write = defaultWrite }: LoggerOptions): Logger {
  const threshold = LOG_LEVELS.indexOf(level)
  const emit =
    (entryLevel: LogLevel) =>
    (message: string, context: LogContext = {}): void => {
      if (LOG_LEVELS.indexOf(entryLevel) < threshold) return
      const entry = { time: new Date().toISOString(), level: entryLevel, message, ...context }
      write(`${JSON.stringify(entry)}\n`)
    }
  return {
    debug: emit('debug'),
    info: emit('info'),
    warn: emit('warn'),
    error: emit('error'),
  }
}
