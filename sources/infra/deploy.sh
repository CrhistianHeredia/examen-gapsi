#!/usr/bin/env bash
# Despliega el back-end en Cloud Run (REQ-31): imágenes, task-service privado,
# IAM de sa-gateway, task-gateway público y reglas + índice de Firestore.
# Se detiene en el primer error.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/config.sh"

usage() {
  cat <<USAGE
uso: $(basename "$0") [--dry-run] [--scale-only] [--skip-firestore] [--help]

  --dry-run         muestra los comandos sin ejecutarlos
  --scale-only      solo cambia min/max instancias de los dos servicios (sin build)
  --skip-firestore  no despliega reglas ni índice (scripts-db/structure.sh)

Variables:
  MIN_INSTANCES  (por defecto 1)  instancias mínimas de cada servicio
  MAX_INSTANCES  (por defecto 3)
  CORS_ORIGIN    (por defecto https://${PROJECT_ID}.web.app,https://${PROJECT_ID}.firebaseapp.com)
  IMAGE_TAG      (por defecto el commit actual, con sufijo -dirty si hay cambios sin commitear)

Destino fijo: proyecto ${PROJECT_ID}, región ${REGION}.
Ejemplos:
  sources/infra/deploy.sh                         # despliegue completo con min 1
  MIN_INSTANCES=0 sources/infra/deploy.sh --scale-only   # bajar a 0 tras verificar
USAGE
}

DRY_RUN=0 SCALE_ONLY=0 SKIP_FIRESTORE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --scale-only) SCALE_ONLY=1 ;;
    --skip-firestore) SKIP_FIRESTORE=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done

[[ "$MIN_INSTANCES" =~ ^[0-9]+$ ]] || die "MIN_INSTANCES debe ser un entero"
[[ "$MAX_INSTANCES" =~ ^[1-9][0-9]*$ ]] || die "MAX_INSTANCES debe ser un entero ≥ 1"
[ "$MIN_INSTANCES" -le "$MAX_INSTANCES" ] || die "MIN_INSTANCES no puede superar MAX_INSTANCES"

# Ejecuta un comando o, con --dry-run, solo lo muestra.
run() {
  printf '+' >&2; printf ' %q' "$@" >&2; echo >&2
  [ "$DRY_RUN" = 1 ] || "$@"
}

GCLOUD_COMMON=(--project "$PROJECT_ID" --region "$REGION" --quiet)
SCALE=(--min-instances "$MIN_INSTANCES" --max-instances "$MAX_INSTANCES")

need gcloud
if [ "$SCALE_ONLY" = 1 ]; then
  step "Escala: min $MIN_INSTANCES / max $MAX_INSTANCES"
  run gcloud run services update "$TASKS_SERVICE" "${GCLOUD_COMMON[@]}" "${SCALE[@]}"
  run gcloud run services update "$GATEWAY_SERVICE" "${GCLOUD_COMMON[@]}" "${SCALE[@]}"
  exit 0
fi

need docker
need git
if [ -z "${IMAGE_TAG:-}" ]; then
  IMAGE_TAG="$(git -C "$REPO_ROOT" rev-parse --short=12 HEAD)"
  [ -z "$(git -C "$REPO_ROOT" status --porcelain)" ] || IMAGE_TAG="${IMAGE_TAG}-dirty"
fi
GATEWAY_IMAGE="${REGISTRY}/${GATEWAY_SERVICE}:${IMAGE_TAG}"
TASKS_IMAGE="${REGISTRY}/${TASKS_SERVICE}:${IMAGE_TAG}"
echo "Proyecto $PROJECT_ID · región $REGION · etiqueta $IMAGE_TAG · min $MIN_INSTANCES / max $MAX_INSTANCES" >&2

if [ "$SKIP_FIRESTORE" = 0 ]; then
  step "Firestore: reglas e índice compuesto"
  run "$REPO_ROOT/scripts-db/structure.sh" --project "$PROJECT_ID"
fi

step "Imágenes → Artifact Registry ($REGISTRY)"
# Login con un access token de corta duración en una configuración de Docker
# temporal: no depende de docker-credential-gcloud en el PATH ni toca
# ~/.docker/config.json.
if [ "$DRY_RUN" = 0 ]; then
  DOCKER_CONFIG="$(mktemp -d)"; export DOCKER_CONFIG
  trap 'rm -rf "$DOCKER_CONFIG"' EXIT
  gcloud auth print-access-token | docker login -u oauth2accesstoken --password-stdin "https://${REGION}-docker.pkg.dev" >/dev/null
else
  echo "+ gcloud auth print-access-token | docker login -u oauth2accesstoken --password-stdin https://${REGION}-docker.pkg.dev  (DOCKER_CONFIG temporal)" >&2
fi
run docker build --platform linux/amd64 -t "$TASKS_IMAGE" -f "$REPO_ROOT/sources/services/tasks/Dockerfile" "$REPO_ROOT/sources/services/tasks"
run docker build --platform linux/amd64 -t "$GATEWAY_IMAGE" -f "$REPO_ROOT/sources/gateway/Dockerfile" "$REPO_ROOT"
run docker push "$TASKS_IMAGE"
run docker push "$GATEWAY_IMAGE"

step "$TASKS_SERVICE (privado, IAM obligatorio)"
run gcloud run deploy "$TASKS_SERVICE" "${GCLOUD_COMMON[@]}" \
  --image "$TASKS_IMAGE" \
  --service-account "$SA_TASKS" \
  --no-allow-unauthenticated \
  --ingress all \
  "${SCALE[@]}" --cpu-boost \
  --set-env-vars "GOOGLE_CLOUD_PROJECT=${PROJECT_ID}"

# sa-gateway puede invocar SOLO task-service (binding a nivel de servicio).
run gcloud run services add-iam-policy-binding "$TASKS_SERVICE" "${GCLOUD_COMMON[@]}" \
  --member "serviceAccount:${SA_GATEWAY}" \
  --role roles/run.invoker

if [ "$DRY_RUN" = 1 ]; then
  TASKS_URL="https://${TASKS_SERVICE}-<hash>.${REGION}.run.app"
else
  TASKS_URL="$(service_url "$TASKS_SERVICE")"
  [ -n "$TASKS_URL" ] || die "no se pudo leer la URL de $TASKS_SERVICE"
fi

step "$GATEWAY_SERVICE (público) → $TASKS_URL"
# "^@^" cambia el separador de --set-env-vars porque CORS_ORIGIN lleva comas.
run gcloud run deploy "$GATEWAY_SERVICE" "${GCLOUD_COMMON[@]}" \
  --image "$GATEWAY_IMAGE" \
  --service-account "$SA_GATEWAY" \
  --allow-unauthenticated \
  "${SCALE[@]}" --cpu-boost \
  --set-env-vars "^@^TASKS_SERVICE_URL=${TASKS_URL}@CORS_ORIGIN=${CORS_ORIGIN}@GOOGLE_CLOUD_PROJECT=${PROJECT_ID}"

if [ "$DRY_RUN" = 0 ]; then
  step "Listo"
  echo "task-gateway: $(service_url "$GATEWAY_SERVICE")" >&2
  echo "task-service: $TASKS_URL" >&2
  echo "Siguiente: sources/infra/verify.sh" >&2
fi
