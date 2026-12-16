#!/usr/bin/env bash
# Corre todas las verificaciones locales (lo mismo que el CI).
# Uso: check.sh [contract|frontend|gateway|go|rules|all]   (por defecto all)
set -uo pipefail
. "$(dirname "$0")/env.sh"
cd "$REPO_ROOT"
target=${1:-all}; fail=0
run() { local name=$1; shift; echo "── $name"; if (eval "$@"); then echo "   ✓ $name"; else echo "   ✗ $name"; fail=1; fi; }
want() { [ "$target" = all ] || [ "$target" = "$1" ]; }

want contract && run contract "npx --yes @redocly/cli lint oas/openapi.yaml"
want frontend && run frontend "cd sources/frontend && { [ -d node_modules ] || npm install --silent; } && npx vitest run && npm run build"
want gateway  && run gateway  "cd sources/gateway && { [ -d node_modules ] || npm install --silent; } && npx vitest run"
# Si el emulador ya corre (dev-up.sh), se reutiliza; si no, emulators:exec lo levanta y lo apaga.
if (exec 3<>/dev/tcp/127.0.0.1/8085) 2>/dev/null; then
  GO_CMD="cd sources/services/tasks && FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 go vet ./... && FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 go test ./..."
  RULES_CMD="npm run test:running-emulator"
else
  GO_CMD="firebase emulators:exec --only firestore --project $DEMO_PROJECT 'cd sources/services/tasks && go vet ./... && go test ./...'"
  RULES_CMD="npm test"
fi
want go       && run go       "$GO_CMD"
want rules    && run rules    "cd scripts-db && { [ -d node_modules ] || npm install --silent; } && $RULES_CMD"
exit $fail
