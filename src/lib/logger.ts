/**
 * Safe application logger. Never logs note bodies, titles, tags, or passcodes.
 */
export function logInfo(event: string, meta?: Record<string, string | number | boolean>): void {
  if (import.meta.env.DEV) {
    console.info(`[pip:${event}]`, meta ?? "");
  }
}

export function logWarn(event: string, meta?: Record<string, string | number | boolean>): void {
  if (import.meta.env.DEV) {
    console.warn(`[pip:${event}]`, meta ?? "");
  }
}

export function logError(event: string, code?: string): void {
  if (import.meta.env.DEV) {
    console.error(`[pip:${event}]`, code ?? "unknown");
  }
}
