#!/usr/bin/env bash
# Siembra tareas de ejemplo (con searchTokens) para un uid (REQ-15).
#   scripts-db/seed.sh <uid>                    # emulador, demo-task-manager
#   scripts-db/seed.sh <uid> --project <id>     # proyecto real (explícito)
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
run_dbtool seed "$@"
