#!/usr/bin/env bash
# Entorno común de los scripts de la skill: raíz del repo, toolchains y carpeta de logs.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
[ -x "$HOME/.local/go/bin/go" ] && export PATH="$HOME/.local/go/bin:$PATH"
[ -x "$HOME/.local/jdk/bin/java" ] && export JAVA_HOME="$HOME/.local/jdk" && export PATH="$JAVA_HOME/bin:$PATH"
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
[ -s "$NVM_DIR/nvm.sh" ] && ! command -v node >/dev/null && . "$NVM_DIR/nvm.sh"
RUN_DIR="${TASK_MANAGER_RUN_DIR:-${TMPDIR:-/tmp}/task-manager-dev}"
mkdir -p "$RUN_DIR"
DEMO_PROJECT=demo-task-manager

# wait_port <puerto> <nombre> [segundos]: espera a que el puerto acepte conexiones.
wait_port() {
  local port=$1 name=$2 secs=${3:-60}
  for _ in $(seq "$secs"); do
    (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null && { echo "  ✓ $name en :$port"; return 0; }
    sleep 1
  done
  echo "  ✗ $name no respondió en :$port (log: $RUN_DIR/$name.log)" >&2
  return 1
}
