# config/

Every piece of configuration and every downloaded model lives here, one sub-folder per tool.
Paths inside these files are relative to the repository root.

| Folder | Used by | Contents |
|---|---|---|
| `engine/settings.yaml` | Python engine (`engine/caseledger/config.py`) | LLM, embedding models, scraper queries, retrieval / prediction / verification parameters, service ports |
| `ollama/ollama.env` | `ollama serve` (via `scripts/start.sh`) | Host, model store location, inference flags |
| `ollama/models/` | Ollama | Downloaded LLM weights (`qwen2.5:7b-instruct`, ~4.4 GB) - **git-ignored** |
| `embeddings/models/` | fastembed | Dense encoder `bge-small-en-v1.5`, `Qdrant/bm25`, cross-encoder `ms-marco-MiniLM-L-6-v2` (~150 MB) - **git-ignored** |
| `mongodb/mongod.conf` | `mongod` | Local MongoDB (data in `data/mongodb`, log in `logs/`) |
| `env/backend.env` | Go gateway (`backend/main.go`) | Port, MongoDB URI, JWT secret, admin credentials, pipeline URL, optional SMTP |
| `env/frontend.env` | Next.js (exported by `scripts/start.sh`) | MongoDB URI, JWT secret, public API URL |
| `env/ai_agent.env` | Document generator (`ai_agent/`) | Local LLM endpoint (Ollama's OpenAI-compatible API) |
| `toolchain/toolchain.env` | `scripts/setup.sh`, `scripts/start.sh` | Points at machine-level tools kept **outside** the repo in `~/Desktop/config/` |

### Outside the repo: `~/Desktop/config/`

Programs and caches that are not project files live in `~/Desktop/config/<tool>/` (paths set in `toolchain/toolchain.env`):
`ollama/app` (Ollama program), `ollama/home/.ollama` (Ollama identity key), `go/sdk` (Go toolchain), `go/path` (Go modules),
`go/cache` (Go build cache), `python/` (Python 3.11 for the venvs), `uv-cache/`, `npm-cache/`, `huggingface/`.
Run `source config/toolchain/toolchain.env` to use these tools in your own shell.

`env/*.env` hold secrets and are git-ignored; commit changes to the `*.env.example` templates instead.
`scripts/setup.sh` creates any missing `.env` from its template.

## Swapping the LLM

1. `OLLAMA_MODELS=$PWD/config/ollama/models ollama pull <model>`
2. Set `llm.model` in `engine/settings.yaml` and `LLM_MODEL` in `env/ai_agent.env`.
3. Restart: `scripts/stop.sh && scripts/start.sh`.

Models that fit a 16 GB Apple-silicon Mac comfortably: `qwen2.5:7b-instruct` (default), `llama3.1:8b`, `qwen2.5:3b-instruct` (faster, weaker).
