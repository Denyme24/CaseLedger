"""Thin client for the local LLM served by Ollama (see config/settings.yaml: llm)."""
import json
import re

import httpx

from caseledger.config import settings


def _cfg() -> dict:
    return settings()["llm"]


def chat(messages: list[dict], *, schema: dict | None = None, temperature: float | None = None,
         max_tokens: int | None = None) -> str:
    cfg = _cfg()
    options = {"temperature": cfg["temperature"] if temperature is None else temperature, "num_ctx": cfg["num_ctx"]}
    if max_tokens:
        options["num_predict"] = max_tokens
    body = {"model": cfg["model"], "messages": messages, "stream": False, "options": options}
    if schema is not None:
        body["format"] = schema
    r = httpx.post(f"{cfg['base_url']}/api/chat", json=body, timeout=cfg["timeout_seconds"])
    r.raise_for_status()
    return r.json()["message"]["content"]


def chat_json(messages: list[dict], schema: dict, **kwargs) -> dict:
    """Structured output: Ollama constrains decoding to `schema`."""
    raw = chat(messages, schema=schema, **kwargs)
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", raw, re.S)
        if not match:
            raise
        return json.loads(match.group(0))


def health() -> dict:
    cfg = _cfg()
    try:
        tags = httpx.get(f"{cfg['base_url']}/api/tags", timeout=5).json()
        names = [m["name"] for m in tags.get("models", [])]
        return {"reachable": True, "model": cfg["model"], "model_available": cfg["model"] in names}
    except httpx.HTTPError as e:
        return {"reachable": False, "model": cfg["model"], "error": str(e)}
