# sources/infra/ — despliegue del back-end en Cloud Run

Scripts para desplegar y verificar el back-end (historia 4). El destino es fijo:
proyecto `gipsatest-cb903`, región `us-central1` (`config.sh`).

| Script | Qué hace |
|---|---|
| `config.sh` | Valores comunes (proyecto, región, servicios, cuentas, `CORS_ORIGIN`, `MIN_INSTANCES`/`MAX_INSTANCES`). Se carga con `source`. |
| `deploy.sh` | Reglas e índice de Firestore → imágenes en Artifact Registry (etiqueta = commit) → `task-service` privado → `run.invoker` de `sa-gateway` solo sobre `task-service` → `task-gateway` público. Se detiene en el primer error. |
| `verify.sh` | Comprobaciones sin token de usuario: `401` Problem Details (REST y `POST /graphql`), CORS (incluido el preflight), gzip y servicio Go privado (REQ-30). Solo lee. |
| `loadtest.mjs` | Prueba de carga con un ID token: N lecturas y N escrituras, p95 del lado del cliente de cada tipo frente a AD-11 (≤ 300 ms / ≤ 500 ms); el valor oficial es el p95 de Cloud Run de `task-gateway`. Se ejecuta en la Fase 4. |

## Requisitos

- `gcloud` con sesión y el proyecto `gipsatest-cb903`; Docker; Firebase CLI con `firebase login` (reglas e índice).
- Permiso para usar `sa-gateway` y `sa-tasks` como cuentas de Cloud Run (`iam.serviceAccounts.actAs`).
- `verify.sh` genera un ID token de `sa-gateway` por impersonación: tu cuenta necesita `roles/iam.serviceAccountTokenCreator` sobre `sa-gateway`.

## Uso

```bash
sources/infra/deploy.sh --dry-run                       # muestra los comandos sin ejecutarlos
sources/infra/deploy.sh                                 # despliegue completo (min 1 / max 3, CPU boost)
sources/infra/verify.sh                                 # 401 (REST y GraphQL), CORS, gzip y REQ-30
MIN_INSTANCES=0 sources/infra/deploy.sh --scale-only    # bajar a 0 tras verificar (costo)
```

Opciones de `deploy.sh`: `--skip-firestore` (no despliega reglas ni índice),
`--scale-only` (solo cambia min/max de los dos servicios). Variables:
`MIN_INSTANCES` (1), `MAX_INSTANCES` (3), `CORS_ORIGIN` (dominios de Firebase
Hosting del proyecto), `IMAGE_TAG` (commit actual; sufijo `-dirty` si hay
cambios sin commitear).

`verify.sh` también sirve contra un gateway local:
`GATEWAY_URL=http://localhost:8080 sources/infra/verify.sh --skip-iam`.

## Prueba de carga (Fase 4)

```bash
TOKEN=<ID token de Firebase> GATEWAY_URL=https://task-gateway-….run.app N=100 node sources/infra/loadtest.mjs
```

- Lecturas (`GET /tasks?limit=20`) y escrituras (`POST /tasks`) corren a la vez,
  a 110 y 28 por minuto (`READS_PER_MIN`, `WRITES_PER_MIN`), por debajo de los
  límites por uid (120 y 30): 100 escrituras tardan ~3,6 min.
- Los p50/p95 que imprime (`cumple_cliente`) se miden en el cliente e incluyen
  la red del operador. El valor oficial de OKR-1/OKR-2 (AD-11) es el p95 de la
  métrica de latencia de peticiones de Cloud Run de `task-gateway`
  (`run.googleapis.com/request_latencies`) durante la ejecución, o el campo
  `latency_ms` de sus logs en ese intervalo.
- Antes de medir hace un calentamiento (`GET /me` y un `GET /tasks`) que no cuenta.
- Las tareas creadas se llaman `loadtest <fecha> #<i>`; bórralas al final con
  `scripts-db/cleanup.sh <uid> --project gipsatest-cb903`.
- En local, con los emuladores, el servicio Go y el gateway en marcha, un token
  del emulador de Auth se obtiene con:

  ```bash
  curl -s -X POST 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake' \
    -H 'content-type: application/json' \
    -d '{"email":"carga@example.com","password":"secreto123","returnSecureToken":true}'
  ```

## Notas

- Los límites viven en memoria por instancia (AD-10): con max 3 instancias el
  límite efectivo es hasta 3× el nominal.
- El gateway envía su ID token de Google en `X-Serverless-Authorization`
  (audiencia = URL de `task-service`) y el token de Firebase en `Authorization`.
  Con `TASKS_SERVICE_URL` en `http://` (local) no se envía el token IAM.
