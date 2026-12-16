#!/usr/bin/env bash
# Estado del stack local: qué puertos responden.
. "$(dirname "$0")/env.sh"
for entry in emulators-firestore:8085 emulators-auth:9099 service:8081 gateway:8080 frontend:5173; do
  name=${entry%%:*}; port=${entry##*:}
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then echo "✓ $name :$port"; else echo "✗ $name :$port"; fi
done
echo "logs: $RUN_DIR"
