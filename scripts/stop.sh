#!/usr/bin/env bash
# Stops services started by scripts/start.sh.
cd "$(dirname "$0")/.."
[ -f logs/pids ] || { echo "nothing to stop"; exit 0; }
while read -r name pid; do
  pkill -P "$pid" 2>/dev/null; kill "$pid" 2>/dev/null && echo "stopped $name"
done < logs/pids
pkill -f "uvicorn services\.(pipeline|verifier|analyzer)_api" 2>/dev/null
pkill -f "next dev" 2>/dev/null
pkill -f "go-build.*/exe/main" 2>/dev/null   # binary started by `go run`
lsof -ti tcp:8000 -sTCP:LISTEN | xargs kill 2>/dev/null
pkill -f "ollama serve" 2>/dev/null; pkill -f "ollama runner" 2>/dev/null
rm -f logs/pids
