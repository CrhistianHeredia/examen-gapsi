#!/usr/bin/env bash
# Verifica el despliegue sin token de usuario (REQ-30, REQ-36, REQ-37, REQ-46 y 401):
#   1. el gateway responde 401 Problem Details sin token (REST y POST /graphql);
#   2. CORS solo para el origen de Hosting (y el preflight no pide token);
#   3. gzip en respuestas > 1 kB;
#   4. task-service rechaza llamadas sin IAM y acepta las de sa-gateway.
# Solo lee: no cambia nada en GCP.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/config.sh"

usage() {
  cat <<USAGE
uso: $(basename "$0") [--skip-iam] [--help]

  --skip-iam  omite la comprobación 4 (por ejemplo, contra un gateway local)

Variables:
  GATEWAY_URL  URL del gateway (por defecto la de ${GATEWAY_SERVICE} en Cloud Run)
  TASKS_URL    URL de task-service (por defecto la de ${TASKS_SERVICE} en Cloud Run)
  CORS_ORIGIN  orígenes permitidos; se prueba el primero

La comprobación 4 genera un ID token de sa-gateway por impersonación: tu cuenta
necesita roles/iam.serviceAccountTokenCreator sobre ${SA_GATEWAY}.
USAGE
}

SKIP_IAM=0
while [ $# -gt 0 ]; do
  case "$1" in
    --skip-iam) SKIP_IAM=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done

need curl
if [ -z "${GATEWAY_URL:-}" ] || { [ "$SKIP_IAM" = 0 ] && [ -z "${TASKS_URL:-}" ]; }; then need gcloud; fi
GATEWAY_URL="${GATEWAY_URL:-$(service_url "$GATEWAY_SERVICE")}"
GATEWAY_URL="${GATEWAY_URL%/}"
[ -n "$GATEWAY_URL" ] || die "no se encontró la URL de $GATEWAY_SERVICE"
ALLOWED_ORIGIN="${CORS_ORIGIN%%,*}"

FAILED=0
ok() { echo "  OK   $*"; }
ko() { echo "  FALLA $*"; FAILED=1; }

# Status y headers (en minúsculas) de una petición; el cuerpo va a $BODY_FILE.
BODY_FILE="$(mktemp)"; HDR_FILE="$(mktemp)"
trap 'rm -f "$BODY_FILE" "$HDR_FILE"' EXIT
# Nunca abortan el script: si curl no conecta, el status es 000 y la
# comprobación se reporta como FALLA.
req() {
  : >"$BODY_FILE"; : >"$HDR_FILE"
  curl -sS -o "$BODY_FILE" -D "$HDR_FILE" -w '%{http_code}' "$@" || true
}
header() { { grep -i "^$1:" "$HDR_FILE" | head -1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'; } || true; }

echo "Gateway: $GATEWAY_URL"

echo "1. 401 sin token"
status="$(req "$GATEWAY_URL/tasks")"
ctype="$(header content-type)"
if [ "$status" = 401 ] && [[ "$ctype" == application/problem+json* ]]; then ok "GET /tasks → 401 $ctype"
else ko "GET /tasks → $status ($ctype)"; fi
status="$(req -X POST -H 'Content-Type: application/json' --data '{"query":"{ me { name } }"}' "$GATEWAY_URL/graphql")"
ctype="$(header content-type)"
if [ "$status" = 401 ] && [[ "$ctype" == application/problem+json* ]]; then ok "POST /graphql → 401 $ctype"
else ko "POST /graphql → $status ($ctype)"; fi

echo "2. CORS"
status="$(req -H 'Origin: https://evil.example' "$GATEWAY_URL/me")"
if [ "$status" != 000 ] && [ -z "$(header access-control-allow-origin)" ]; then ok "origen ajeno sin Access-Control-Allow-Origin"
else ko "origen ajeno → $status, Access-Control-Allow-Origin: '$(header access-control-allow-origin)'"; fi
req -H "Origin: $ALLOWED_ORIGIN" "$GATEWAY_URL/me" >/dev/null
if [ "$(header access-control-allow-origin)" = "$ALLOWED_ORIGIN" ]; then ok "origen $ALLOWED_ORIGIN permitido"
else ko "origen $ALLOWED_ORIGIN sin Access-Control-Allow-Origin"; fi
status="$(req -X OPTIONS -H "Origin: $ALLOWED_ORIGIN" -H 'Access-Control-Request-Method: POST' \
  -H 'Access-Control-Request-Headers: authorization,content-type' "$GATEWAY_URL/tasks")"
if [ "$status" = 204 ] && [ "$(header access-control-allow-origin)" = "$ALLOWED_ORIGIN" ]; then ok "preflight → 204 sin token"
else ko "preflight → $status"; fi

echo "3. gzip"
# Sin token no hay respuestas grandes: el 401 incluye la ruta en "instance",
# así que una ruta larga produce un Problem Details > 1 kB.
long_path="/tasks/$(printf 'x%.0s' $(seq 1 1500))"
status="$(req -H 'Accept-Encoding: gzip' "$GATEWAY_URL$long_path")"
if [ "$status" = 401 ] && [ "$(header content-encoding)" = gzip ]; then ok "401 > 1 kB servido con gzip ($(wc -c <"$BODY_FILE") bytes comprimidos)"
else ko "respuesta > 1 kB → $status, Content-Encoding: '$(header content-encoding)'"; fi

if [ "$SKIP_IAM" = 0 ]; then
  echo "4. task-service privado (REQ-30)"
  TASKS_URL="${TASKS_URL:-$(service_url "$TASKS_SERVICE")}"
  TASKS_URL="${TASKS_URL%/}"
  [ -n "$TASKS_URL" ] || die "no se encontró la URL de $TASKS_SERVICE"
  echo "  task-service: $TASKS_URL"
  status="$(req "$TASKS_URL/tasks")"
  if { [ "$status" = 401 ] || [ "$status" = 403 ]; } && [[ "$(header content-type)" != application/problem+json* ]]; then
    ok "sin IAM → $status de Cloud Run"
  else ko "sin IAM → $status ($(header content-type))"; fi

  # Con el ID token de sa-gateway, Cloud Run deja pasar la petición: responde el
  # servicio Go (401 Problem Details porque falta el token de Firebase).
  if sa_token="$(gcloud auth print-identity-token --impersonate-service-account="$SA_GATEWAY" \
      --audiences="$TASKS_URL" --include-email 2>/dev/null)"; then
    status="$(req -H "X-Serverless-Authorization: Bearer $sa_token" "$TASKS_URL/tasks")"
    if [ "$status" = 401 ] && [[ "$(header content-type)" == application/problem+json* ]]; then
      ok "con sa-gateway → pasa IAM (el servicio Go responde 401 Problem Details sin token de Firebase)"
    else ko "con sa-gateway → $status ($(header content-type))"; fi
  else
    ko "no se pudo impersonar $SA_GATEWAY (¿falta roles/iam.serviceAccountTokenCreator?)"
  fi
fi

echo
if [ "$FAILED" = 0 ]; then echo "Todas las comprobaciones pasaron."; else echo "Hay comprobaciones fallidas." >&2; exit 1; fi
