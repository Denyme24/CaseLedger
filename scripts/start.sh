#!/usr/bin/env bash
# Starts every CaseLedger service in the background. Logs: logs/<service>.log
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
# Ollama / Go / Python caches live in ~/Desktop/config (see config/toolchain/toolchain.env)
source config/toolchain/toolchain.env
mkdir -p logs data/mongodb
PIDS=logs/pids; : > "$PIDS.tmp"; [ -f "$PIDS" ] && cat "$PIDS" >> "$PIDS.tmp"; mv "$PIDS.tmp" "$PIDS"

up() { curl -s -o /dev/null --max-time 2 "$1"; }
launch() { # name, workdir, command...
  local name=$1 dir=$2; shift 2
  # exec so the recorded PID is the service itself and no wrapper keeps this terminal's output open
  ( cd "$dir" || exit 1; exec nohup "$@" > "$ROOT/logs/$name.log" 2>&1 < /dev/null ) &
  echo "$name $!" >> "$ROOT/$PIDS"
  echo "   started $name (logs/$name.log)"
}

echo "==> MongoDB (config/mongodb/mongod.conf)"
if ! command -v mongod >/dev/null; then
  echo "   mongod not installed - login/admin disabled (see scripts/setup.sh)"
elif pgrep -x mongod >/dev/null; then
  echo "   already running"
else
  launch mongodb "$ROOT" mongod --config config/mongodb/mongod.conf
fi

echo "==> Ollama (config/ollama/ollama.env)"
set -a; source config/ollama/ollama.env; set +a
export OLLAMA_MODELS="$ROOT/$OLLAMA_MODELS"
up "http://$OLLAMA_HOST/api/version" && echo "   already running" || launch ollama "$ROOT" env HOME="$OLLAMA_HOME_DIR" ollama serve

echo "==> Engine services"
launch verifier engine .venv/bin/uvicorn services.verifier_api:app --host 127.0.0.1 --port 9100
launch pipeline engine .venv/bin/uvicorn services.pipeline_api:app --host 127.0.0.1 --port 9000
launch analyzer engine .venv/bin/uvicorn services.analyzer_api:app --host 127.0.0.1 --port 9001
[ -d ai_agent/.venv ] && launch ai_agent ai_agent .venv/bin/uvicorn main:app --host 127.0.0.1 --port 8001

echo "==> Go API gateway (config/env/backend.env)"
sleep 2
launch backend backend go run main.go

echo "==> Frontend (config/env/frontend.env)"
set -a; source config/env/frontend.env; set +a
launch frontend frontend npm run dev

echo
echo "Waiting for services..."
for i in $(seq 1 90); do
  up http://127.0.0.1:9000/api/health && up http://127.0.0.1:8000/api/research/health && up http://localhost:3000 && break
  sleep 2
done
curl -s http://127.0.0.1:8000/api/research/health; echo
echo
echo "CaseLedger:      http://localhost:3000/research"
echo "Gateway (Go):    http://localhost:8000"
echo "Pipeline docs:   http://127.0.0.1:9000/docs   Verifier docs: http://127.0.0.1:9100/docs"
echo "Stop with:       scripts/stop.sh"
