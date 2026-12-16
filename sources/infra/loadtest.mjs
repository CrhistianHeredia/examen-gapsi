#!/usr/bin/env node
// Prueba de carga del gateway (REQ-32, OKR-1, OKR-2): N lecturas (GET /tasks)
// y N escrituras (POST /tasks) con un ID token de Firebase; muestra el p95 de
// cada tipo frente a los objetivos de AD-11 (≤ 300 ms lecturas, ≤ 500 ms
// escrituras). Lecturas y escrituras corren a la vez, cada una a un ritmo por
// debajo de su límite por uid (AD-10: 120 y 30 por minuto) para medir latencia
// y no 429. El p95 que muestra es del lado del cliente (incluye la red); el valor
// oficial de AD-11 es el p95 de la latencia de Cloud Run de task-gateway (o del
// campo latency_ms de sus logs) durante la ejecución.
//
//   TOKEN=<id token> node sources/infra/loadtest.mjs
//   TOKEN=... GATEWAY_URL=https://task-gateway-....run.app N=100 node sources/infra/loadtest.mjs
//
// Las tareas creadas se llaman "loadtest <fecha> #<i>"; bórralas al final con
// scripts-db/cleanup.sh <uid> [--project <id>].

const HELP = `uso: TOKEN=<id token de Firebase> [GATEWAY_URL=...] [N=100] node sources/infra/loadtest.mjs

Variables:
  TOKEN           ID token de Firebase del usuario de prueba (obligatorio)
  GATEWAY_URL     por defecto http://localhost:8080
  N               lecturas y escrituras que se hacen de cada tipo (por defecto 100)
  READS_PER_MIN   ritmo de lecturas (por defecto 110; límite 120/min/uid)
  WRITES_PER_MIN  ritmo de escrituras (por defecto 28; límite 30/min/uid)`;

const TARGET_MS = { lecturas: 300, escrituras: 500 };

function fail(message) {
  console.error(`error: ${message}\n\n${HELP}`);
  process.exit(2);
}

function positiveInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) fail(`${name} debe ser un entero positivo`);
  return n;
}

/** Percentil por rango más cercano. */
export function percentile(values, p) {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ejecuta `n` veces `fn(i)` a `perMin` por minuto, en secuencia; mide cada una. */
async function paced(n, perMin, fn) {
  const interval = 60_000 / perMin;
  const start = performance.now();
  const results = [];
  for (let i = 0; i < n; i++) {
    const wait = start + i * interval - performance.now();
    if (wait > 0) await sleep(wait);
    const t0 = performance.now();
    let status = 0;
    try {
      const res = await fn(i);
      await res.arrayBuffer();
      status = res.status;
    } catch (err) {
      status = `error: ${err.cause?.code ?? err.message}`;
    }
    results.push({ status, ms: performance.now() - t0 });
  }
  return results;
}

function summarize(name, results, okStatus) {
  const ok = results.filter((r) => r.status === okStatus).map((r) => r.ms);
  const others = {};
  for (const r of results) if (r.status !== okStatus) others[r.status] = (others[r.status] ?? 0) + 1;
  const p95 = percentile(ok, 95);
  return {
    tipo: name,
    total: results.length,
    ok: ok.length,
    otros: others,
    p50_ms: Math.round(percentile(ok, 50)),
    p95_ms: Math.round(p95),
    max_ms: Math.round(Math.max(...ok)),
    objetivo_ms: TARGET_MS[name],
    cumple_cliente: ok.length > 0 && p95 <= TARGET_MS[name],
  };
}

async function main() {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log(HELP);
    return;
  }
  const token = process.env.TOKEN;
  if (!token) fail('falta TOKEN');
  const base = (process.env.GATEWAY_URL ?? 'http://localhost:8080').replace(/\/+$/, '');
  const n = positiveInt('N', 100);
  const readsPerMin = positiveInt('READS_PER_MIN', 110);
  const writesPerMin = positiveInt('WRITES_PER_MIN', 28);
  const headers = { authorization: `Bearer ${token}`, 'accept-encoding': 'gzip' };
  const label = `loadtest ${new Date().toISOString()}`;

  // Calentamiento (no se mide): valida el token, abre las conexiones y hace
  // una lectura para que el servicio Go y Firestore ya estén activos.
  const me = await fetch(`${base}/me`, { headers });
  if (me.status !== 200) fail(`GET /me respondió ${me.status}; revisa TOKEN y GATEWAY_URL`);
  const { uid } = await me.json();
  const warm = await fetch(`${base}/tasks?limit=1`, { headers });
  await warm.arrayBuffer();
  if (warm.status !== 200) fail(`GET /tasks respondió ${warm.status} en el calentamiento`);

  const minutes = Math.max(n / readsPerMin, n / writesPerMin);
  console.error(`Gateway ${base} · uid ${uid} · ${n} lecturas y ${n} escrituras (~${minutes.toFixed(1)} min)`);

  const [reads, writes] = await Promise.all([
    paced(n, readsPerMin, () => fetch(`${base}/tasks?limit=20`, { headers })),
    paced(n, writesPerMin, (i) =>
      fetch(`${base}/tasks`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ title: `${label} #${i + 1}`, description: 'prueba de carga' }),
      }),
    ),
  ]);

  const summary = [summarize('lecturas', reads, 200), summarize('escrituras', writes, 201)];
  console.table(summary.map(({ otros, ...row }) => ({ ...row, otros: JSON.stringify(otros) })));
  console.log(JSON.stringify({ gateway: base, uid, n, resultados: summary }));
  console.error(
    'Nota: estas latencias se miden en el cliente e incluyen la red del operador. El valor oficial de OKR-1/OKR-2 ' +
      '(AD-11) es el p95 de la métrica de latencia de peticiones de Cloud Run de task-gateway (o del campo ' +
      'latency_ms de sus logs) durante esta ejecución.',
  );
  console.error(`Borra las tareas de prueba con: scripts-db/cleanup.sh ${uid} [--project <id>]`);
  if (summary.some((s) => s.ok < s.total)) process.exitCode = 1;
}

await main();
