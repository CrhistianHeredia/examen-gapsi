import pino from 'pino';

// Cloud Logging lee el nivel del campo "severity"; pino escribe "level" numérico.
const SEVERITY = { trace: 'DEBUG', debug: 'DEBUG', info: 'INFO', warn: 'WARNING', error: 'ERROR', fatal: 'CRITICAL' };

/** Opciones de pino con los nombres de campo de Cloud Logging (severity, message). */
export const loggerOptions = {
  base: undefined,
  messageKey: 'message',
  formatters: {
    level: (label) => ({ severity: SEVERITY[label] ?? 'DEFAULT' }),
  },
};

/** @param {import('pino').DestinationStream} [stream] */
export function createLogger(stream) {
  return stream ? pino(loggerOptions, stream) : pino(loggerOptions);
}
