#!/usr/bin/env bash
# Levanta el stack local completo contra los emuladores (proyecto demo, nunca GCP):
# emuladores Firestore+Auth (8085/9099), servicio Go (8081), gateway (8080), front (5173).
# Logs y PIDs en $RUN_DIR. Detener con dev-down.sh.
set -euo pipefail
. "$(dirname "$0")/env.sh"
cd "$REPO_ROOT"

start() { # start <nombre> <dir> <comando...>
  local name=$1 dir=$2; shift 2
  if [ -f "$RUN_DIR/$name.pid" ] && kill -0 "$(cat "$RUN_DIR/$name.pid")" 2>/dev/null; then
    echo "  · $name ya está corriendo"; return 0
  fi
  # exec: el subshell se convierte en el proceso (sin padre colgado que retenga la
  # salida); setsid le da su propia sesión para que dev-down.sh mate el grupo entero.
  (cd "$dir" && exec setsid "$@" >"$RUN_DIR/$name.log" 2>&1 </dev/null) &
  echo $! >"$RUN_DIR/$name.pid"
}

echo "Dependencias…"
[ -d sources/gateway/node_modules ] || (cd sources/gateway && npm install --silent)
[ -d sources/frontend/node_modules ] || (cd sources/frontend && npm install --silent)
[ -f sources/frontend/.env.local ] || { cp sources/frontend/.env.example sources/frontend/.env.local; echo "  creado sources/frontend/.env.local desde .env.example"; }

echo "Arrancando…"
start emulators . firebase emulators:start --only firestore,auth --project "$DEMO_PROJECT"
wait_port 8085 emulators 90; wait_port 9099 emulators 30
scripts-db/structure.sh >"$RUN_DIR/structure.log" 2>&1 && echo "  ✓ reglas cargadas en el emulador"

start service sources/services/tasks env PORT=8081 GOOGLE_CLOUD_PROJECT="$DEMO_PROJECT" \
  FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 go run ./cmd/server
wait_port 8081 service 120

start gateway sources/gateway env PORT=8080 GOOGLE_CLOUD_PROJECT="$DEMO_PROJECT" \
  FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 TASKS_SERVICE_URL=http://localhost:8081 npm start
wait_port 8080 gateway 60

start frontend sources/frontend npm run dev -- --port 5173 --strictPort
wait_port 5173 frontend 60

echo
echo "Listo: http://localhost:5173  (logs en $RUN_DIR)"
echo "Semilla: entra una vez, toma tu uid con uid.sh y corre scripts-db/seed.sh <uid>"
