#!/usr/bin/env bash
# Detiene lo que levantó dev-up.sh (cada proceso con su grupo).
. "$(dirname "$0")/env.sh"
for name in frontend gateway service emulators; do
  f="$RUN_DIR/$name.pid"
  [ -f "$f" ] || continue
  pid=$(cat "$f")
  if kill -0 "$pid" 2>/dev/null; then kill -- "-$pid" 2>/dev/null || kill "$pid"; echo "  detenido $name"; fi
  rm -f "$f"
done
