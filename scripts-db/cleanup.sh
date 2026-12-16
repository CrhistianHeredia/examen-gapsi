#!/usr/bin/env bash
# Borra todas las tareas de un uid; no toca otros usuarios (REQ-39).
#   scripts-db/cleanup.sh <uid>                 # emulador, demo-task-manager
#   scripts-db/cleanup.sh <uid> --project <id>  # proyecto real (explícito)
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
run_dbtool cleanup "$@"
