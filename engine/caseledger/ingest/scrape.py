"""Polite Indian Kanoon crawler for Supreme Court judgments.

Respects robots.txt, waits `scraper.delay_seconds` between requests and stores
one structured JSON file per judgment in `paths.corpus_dir`.

Indian Kanoon tags judgment paragraphs with rhetorical roles (Facts, Issue,
PetArg, RespArg, Precedent, Section, CDiscource, Conclusion); we keep them so
the indexer can do rationale-aware chunking.

    python -m caseledger.ingest.scrape [--max-docs N]
"""
import argparse
import json
import re
import time
import urllib.robotparser
from urllib.parse import quote_plus

import httpx
from bs4 import BeautifulSoup

from caseledger.config import path, settings

STATUTE_LINK = re.compile(r"^(article|section|sec\.|order|rule|schedule)\b|\b(act|code|constitution)\b", re.I)
DATE_IN_TITLE = re.compile(r"\bon (\d{1,2} \w+,? \d{4})\s*$")
YEAR = re.compile(r"(\d{4})\s*$")


class Crawler:
    def __init__(self):
        cfg = settings()["scraper"]
        self.base = cfg["base_url"].rstrip("/")
        self.delay = cfg["delay_seconds"]
        self.client = httpx.Client(headers={"User-Agent": cfg["user_agent"]}, timeout=60, follow_redirects=True)
        # Fetch robots.txt with our own client: RobotFileParser.read() uses urllib's
        # default UA, gets a 403 and then treats the whole site as disallowed.
        self.robots = urllib.robotparser.RobotFileParser()
        self.robots.parse(self.client.get(self.base + "/robots.txt").text.splitlines())
        self.user_agent = cfg["user_agent"]
        self._last = 0.0

    def get(self, url: str) -> str | None:
        if not self.robots.can_fetch(self.user_agent, url):
            print(f"  robots.txt disallows {url}, skipping")
            return None
        wait = self.delay - (time.time() - self._last)
        if wait > 0:
            time.sleep(wait)
        self._last = time.time()
        try:
            r = self.client.get(url)
        except httpx.HTTPError as e:
            print(f"  request failed {url}: {e}")
            return None
        if r.status_code != 200:
            print(f"  HTTP {r.status_code} for {url}")
            return None
        return r.text

    def search(self, query: str, page: int) -> list[str]:
        q = quote_plus(f"{query} doctypes: supremecourt")
        html = self.get(f"{self.base}/search/?formInput={q}&pagenum={page}")
        if not html:
            return []
        ids = re.findall(r'href="/docfragment/(\d+)/', html) + re.findall(r'href="/doc/(\d+)/"', html)
        return list(dict.fromkeys(ids))


def parse_judgment(doc_id: str, html: str) -> dict | None:
    soup = BeautifulSoup(html, "lxml")
    body = soup.select_one("div.judgments")
    if body is None:
        return None

    def text_of(sel):
        el = body.select_one(sel)
        return el.get_text(" ", strip=True) if el else ""

    source = text_of(".docsource_main")
    if "supreme court" not in source.lower():
        return None
    title = text_of("h2.doc_title")
    citations_raw = text_of("h3.doc_citations").replace("Equivalent citations:", "")
    citations = [c.strip() for c in citations_raw.split(",") if c.strip()]
    author = text_of("h3.doc_author").replace("Author:", "").strip()
    bench = [b.strip() for b in text_of("h3.doc_bench").replace("Bench:", "").split(",") if b.strip()]
    date_match = DATE_IN_TITLE.search(title)
    date = date_match.group(1) if date_match else ""
    year_match = YEAR.search(date)
    case_name = DATE_IN_TITLE.sub("", title).strip()

    paragraphs, statutes, cited = [], {}, {}
    role = "Unlabelled"
    for el in body.find_all(["p", "blockquote"]):
        if el.find_parent("blockquote") is not None:
            continue
        txt = re.sub(r"\s+", " ", el.get_text(" ", strip=True))
        if not txt:
            continue
        role = el.get("data-structure") or (role if el.name == "blockquote" else "Unlabelled")
        paragraphs.append({"role": role, "quote": el.name == "blockquote", "text": txt})
        for a in el.find_all("a", href=True):
            m = re.match(r"^/doc/(\d+)/$", a["href"])
            label = re.sub(r"\s+", " ", a.get_text(" ", strip=True))
            if not m or not label:
                continue
            (statutes if STATUTE_LINK.search(label) else cited)[m.group(1)] = label

    if len(paragraphs) < 5:
        return None
    return {
        "doc_id": doc_id,
        "url": f"https://indiankanoon.org/doc/{doc_id}/",
        "court": "Supreme Court of India",
        "title": title,
        "case_name": case_name,
        "date": date,
        "year": int(year_match.group(1)) if year_match else None,
        "citations": citations,
        "author": author,
        "bench": bench,
        "statutes": sorted(set(statutes.values())),
        "cited_cases": [{"doc_id": k, "name": v} for k, v in cited.items()],
        "outcome": detect_outcome(paragraphs),
        "paragraphs": paragraphs,
    }


OUTCOME_PATTERNS = [
    ("PARTLY_ALLOWED", re.compile(r"\b(partly|partially) allowed\b|\ballowed in part\b", re.I)),
    ("ALLOWED", re.compile(r"\b(appeals?|petitions?|writ petitions?)\b[^.]{0,60}\b(is|are|stands?|stand)\s+(accordingly\s+|hereby\s+)?allowed\b|\bset aside\b", re.I)),
    ("DISMISSED", re.compile(r"\b(appeals?|petitions?|writ petitions?)\b[^.]{0,60}\b(is|are|stands?|stand)\s+(accordingly\s+|hereby\s+)?dismissed\b|\bdevoid of merit\b|\bno merit\b", re.I)),
]


def detect_outcome(paragraphs: list[dict]) -> str:
    """Heuristic outcome label from the Conclusion (or final) paragraphs."""
    tail = [p["text"] for p in paragraphs if p["role"] == "Conclusion"] or [p["text"] for p in paragraphs[-6:]]
    text = " ".join(tail[-6:])
    for label, pattern in OUTCOME_PATTERNS:
        if pattern.search(text):
            return label
    return "UNKNOWN"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-docs", type=int, default=settings()["scraper"]["max_docs"])
    parser.add_argument("--pages", type=int, default=settings()["scraper"]["pages_per_query"])
    args = parser.parse_args()

    out_dir = path("corpus_dir")
    out_dir.mkdir(parents=True, exist_ok=True)
    have = {p.stem for p in out_dir.glob("*.json")}
    crawler = Crawler()
    saved = len(have)
    print(f"{saved} judgments already in corpus")

    for query in settings()["scraper"]["queries"]:
        for page in range(args.pages):
            ids = crawler.search(query, page)
            print(f"[{query!r} p{page}] {len(ids)} results")
            for doc_id in ids:
                if saved >= args.max_docs:
                    print(f"reached max_docs={args.max_docs}")
                    return
                if doc_id in have:
                    continue
                have.add(doc_id)
                html = crawler.get(f"{crawler.base}/doc/{doc_id}/")
                doc = parse_judgment(doc_id, html) if html else None
                if doc is None:
                    continue
                doc["topic_query"] = query
                (out_dir / f"{doc_id}.json").write_text(json.dumps(doc, ensure_ascii=False))
                saved += 1
                print(f"  [{saved}] {doc['case_name'][:70]} ({doc['year']}) outcome={doc['outcome']}")


if __name__ == "__main__":
    main()
