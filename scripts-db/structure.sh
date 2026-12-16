#!/usr/bin/env bash
# Crea la estructura de Firestore (REQ-14): reglas e índice compuesto.
#   scripts-db/structure.sh                     # carga las reglas en el emulador
#   scripts-db/structure.sh --project <id>      # despliega reglas e índices al proyecto
# Sin --project usa el emulador (FIRESTORE_EMULATOR_HOST, por defecto
# 127.0.0.1:8085) con demo-task-manager. El emulador no usa índices compuestos:
# el índice solo se crea y valida al desplegar con --project.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
project=""
while [ $# -gt 0 ]; do
  case "$1" in
    --project)
      [ $# -ge 2 ] && [ -n "$2" ] || { echo "error: --project necesita un ID" >&2; exit 2; }
      project="$2"; shift 2 ;;
    *) echo "uso: $(basename "$0") [--project <id>]" >&2; exit 2 ;;
  esac
done

if [ -n "$project" ]; then
  command -v firebase >/dev/null || { echo "error: Firebase CLI no está en el PATH" >&2; exit 1; }
  cd "$REPO_ROOT"
  echo "Desplegando reglas e índices de Firestore en $project" >&2
  firebase deploy --only firestore:rules,firestore:indexes --project "$project"
  exit 0
fi

host="${FIRESTORE_EMULATOR_HOST:-127.0.0.1:8085}"
command -v node >/dev/null || { echo "error: Node no está en el PATH" >&2; exit 1; }
command -v curl >/dev/null || { echo "error: curl no está en el PATH" >&2; exit 1; }
body="$(node -e 'const fs=require("fs");process.stdout.write(JSON.stringify({rules:{files:[{name:"firestore.rules",content:fs.readFileSync(process.argv[1],"utf8")}]}}))' "$REPO_ROOT/scripts-db/firestore.rules")"
status="$(curl -sS -o /dev/stderr -w '%{http_code}' -X PUT \
  -H 'Content-Type: application/json' --data-binary "$body" \
  "http://$host/emulator/v1/projects/demo-task-manager:securityRules")" || {
  echo "error: no se pudo conectar con el emulador de Firestore en $host" >&2; exit 1; }
if [ "$status" != "200" ]; then
  echo "error: el emulador respondió $status al cargar las reglas" >&2
  exit 1
fi
echo "Reglas cargadas en el emulador ($host, demo-task-manager)." >&2
echo "Aviso: el emulador no usa índices compuestos; scripts-db/firestore.indexes.json se despliega con --project <id>." >&2
