# Funciones comunes de seed.sh y cleanup.sh (se carga con source).
# Uso: run_dbtool <seed|cleanup> <uid> [--project <id>]
# Sin --project usa el emulador de Firestore (FIRESTORE_EMULATOR_HOST, por
# defecto 127.0.0.1:8085) con el proyecto demo-task-manager. Con --project
# apunta al proyecto real indicado (sin emulador).

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

run_dbtool() {
  local cmd="$1"; shift
  local uid="" project=""
  while [ $# -gt 0 ]; do
    case "$1" in
      --project)
        [ $# -ge 2 ] && [ -n "$2" ] || { echo "error: --project necesita un ID" >&2; return 2; }
        project="$2"; shift 2 ;;
      -*) echo "error: opción desconocida $1" >&2; return 2 ;;
      *)
        [ -z "$uid" ] || { echo "error: sobra el argumento $1" >&2; return 2; }
        uid="$1"; shift ;;
    esac
  done
  if [ -z "${uid// /}" ]; then
    echo "uso: $(basename "$0") <uid> [--project <id>]" >&2
    echo "error: falta el uid" >&2
    return 2
  fi
  command -v go >/dev/null || { echo "error: Go no está en el PATH" >&2; return 1; }

  cd "$REPO_ROOT/sources/services/tasks" || return 1
  if [ -n "$project" ]; then
    echo "Proyecto real: $project" >&2
    env -u FIRESTORE_EMULATOR_HOST go run ./cmd/dbtool "$cmd" -uid "$uid" -project "$project"
  else
    FIRESTORE_EMULATOR_HOST="${FIRESTORE_EMULATOR_HOST:-127.0.0.1:8085}" \
      go run ./cmd/dbtool "$cmd" -uid "$uid" -project demo-task-manager
  fi
}
