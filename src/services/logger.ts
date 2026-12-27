export type LogContext = Record<string, unknown>

function writeToConsole(method: 'error' | 'warn' | 'debug', message: string, cause?: unknown, context?: LogContext) {
  const details = [cause, context].filter((value) => value !== undefined)
  console[method](message, ...details)
}

export function reportError(message: string, cause?: unknown, context?: LogContext) {
  writeToConsole('error', message, cause, context)
}

export function reportWarning(message: string, cause?: unknown, context?: LogContext) {
  writeToConsole('warn', message, cause, context)
}

export function reportDebug(message: string, cause?: unknown, context?: LogContext) {
  if (import.meta.env.DEV) writeToConsole('debug', message, cause, context)
}
