/**
 * Escribe una línea JSON por petición con route, status y latency_ms (REQ-16,
 * OKR-1/2). Escucha 'close' (no 'finish') porque se emite también cuando el
 * cliente se desconecta antes de terminar la respuesta. Nunca registra
 * headers, tokens ni cuerpos.
 */
export function createRequestLogger(logger) {
  return (req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('close', () => {
      const latencyMs = Number(process.hrtime.bigint() - start) / 1e6;
      const route = req.route ? `${req.baseUrl}${req.route.path}` : req.path;
      logger.info(
        {
          method: req.method,
          route,
          status: res.statusCode,
          latency_ms: Math.round(latencyMs * 1000) / 1000,
          trace: req.get('x-cloud-trace-context'),
        },
        'request',
      );
    });
    next();
  };
}
