# Configuración común de los scripts de sources/infra/ (se carga con source).
# El destino es fijo: todo despliegue va a gipsatest-cb903 / us-central1.

PROJECT_ID="gipsatest-cb903"
REGION="us-central1"
REPOSITORY="task-manager"
REGISTRY="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPOSITORY}"

GATEWAY_SERVICE="task-gateway"
TASKS_SERVICE="task-service"
SA_GATEWAY="sa-gateway@${PROJECT_ID}.iam.gserviceaccount.com"
SA_TASKS="sa-tasks@${PROJECT_ID}.iam.gserviceaccount.com"

# Orígenes de Firebase Hosting permitidos por CORS (lista separada por comas).
CORS_ORIGIN="${CORS_ORIGIN:-https://${PROJECT_ID}.web.app,https://${PROJECT_ID}.firebaseapp.com}"

# Escala (AD-11): min 1 por defecto; bajar a 0 tras verificar para ahorrar costo.
MIN_INSTANCES="${MIN_INSTANCES:-1}"
MAX_INSTANCES="${MAX_INSTANCES:-3}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

die() { echo "error: $*" >&2; exit 1; }
step() { echo; echo "==> $*" >&2; }
need() { command -v "$1" >/dev/null || die "$1 no está en el PATH"; }

# URL de un servicio de Cloud Run (solo lectura).
service_url() {
  gcloud run services describe "$1" --project "$PROJECT_ID" --region "$REGION" --format 'value(status.url)'
}
