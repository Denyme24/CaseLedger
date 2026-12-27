#!/usr/bin/env bash
# One-time setup for CaseLedger on macOS (Apple Silicon). Re-runnable.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"

# Ollama, Go, Python and all download caches go to ~/Desktop/config/<tool>/
source config/toolchain/toolchain.env
GO_VERSION=1.27.3

echo "==> System tools (into $TOOLS_HOME)"
command -v uv >/dev/null || brew install uv
if [ ! -x "$OLLAMA_APP/bin/ollama" ]; then
  mkdir -p "$OLLAMA_APP/bin" "$OLLAMA_HOME_DIR"
  curl -fL https://github.com/ollama/ollama/releases/latest/download/ollama-darwin.tgz | tar -xz -C "$OLLAMA_APP/bin"
fi
if [ ! -x "$GOROOT/bin/go" ]; then
  mkdir -p "$GOROOT"
  curl -fL "https://go.dev/dl/go$GO_VERSION.darwin-arm64.tar.gz" | tar -xz -C "$GOROOT" --strip-components 1
fi
command -v mongod >/dev/null || echo "   MongoDB not installed: login/admin pages need it (research works without it)"

echo "==> Service env files (config/env)"
for f in config/env/*.example; do
  target="${f%.example}"
  [ -f "$target" ] || { cp "$f" "$target"; echo "   created $target - fill in secrets"; }
done

echo "==> Python engine (engine/.venv)"
[ -d engine/.venv ] || uv venv --python 3.11 engine/.venv
uv pip install --python engine/.venv/bin/python -r engine/requirements.txt

echo "==> Document generator (ai_agent/.venv)"
[ -d ai_agent/.venv ] || uv venv --python 3.11 ai_agent/.venv
uv pip install --python ai_agent/.venv/bin/python -r ai_agent/requirements.txt

echo "==> Frontend / backend dependencies"
(cd frontend && npm install)
(cd backend && go mod download)

echo "==> Local LLM (stored in config/ollama/models)"
set -a; source config/ollama/ollama.env; set +a
export OLLAMA_MODELS="$ROOT/$OLLAMA_MODELS"
if ! curl -s "http://$OLLAMA_HOST/api/version" >/dev/null; then
  mkdir -p logs; HOME="$OLLAMA_HOME_DIR" nohup ollama serve > logs/ollama.log 2>&1 &
  sleep 3
fi
MODEL=$(grep -E '^\s+model:' config/engine/settings.yaml | head -1 | awk '{print $2}')
ollama pull "$MODEL"

echo "==> Knowledge base (scrape Indian Kanoon + build index); skip with SKIP_DATA=1"
if [ "${SKIP_DATA:-0}" != "1" ]; then
  (cd engine && .venv/bin/python -m caseledger.ingest.scrape && .venv/bin/python -m caseledger.ingest.build_index)
fi
echo "Setup complete. Start everything with: scripts/start.sh"
