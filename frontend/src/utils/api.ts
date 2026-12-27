// Central API configuration and types for the CaseLedger research pipeline.

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export type ResearchMode = "caseledger" | "baseline";

export interface ResearchFilters {
  year_from?: number;
  year_to?: number;
}

export interface ResearchRequest {
  facts: string;
  query: string;
  mode: ResearchMode;
  filters?: ResearchFilters;
}

export interface RetrievedChunk {
  doc_id: string;
  case_name: string;
  citation: string;
  year: number | null;
  role: string;
  text: string;
  score: number;
  url: string;
}

export interface Retrieval {
  method: string;
  chunks: RetrievedChunk[];
}

export interface Precedent {
  case_name: string;
  citation: string;
  proposition: string;
}

export interface AnalysisIssue {
  issue: string;
  applicable_law: string[];
  precedents: Precedent[];
  reasoning: string;
}

export interface Analysis {
  issues: AnalysisIssue[];
}

export type Verdict = "ALLOWED" | "DISMISSED" | "PARTLY_ALLOWED" | "UNCERTAIN";

export interface Prediction {
  verdict: Verdict;
  verdict_label: string;
  summary: string;
  stated_confidence: number;
  agreement: number;
  /** Share of cited authority that survived verification (0-1); absent when nothing was verified against. */
  grounding?: number;
  confidence: number;
  samples: string[];
}

export type CitationStatus = "VERIFIED" | "UNVERIFIED" | "FABRICATED";

export interface MatchedCase {
  doc_id: string;
  case_name: string;
  citations: string[];
  year: number | null;
  url: string;
}

export interface CitationEvidence {
  text: string;
  role: string;
  score: number;
}

export interface CitationCheck {
  id: string;
  case_name: string;
  citation: string;
  proposition: string;
  status: CitationStatus;
  explanation: string;
  matched_case: MatchedCase | null;
  evidence: CitationEvidence | null;
}

export interface VerificationSummary {
  total: number;
  verified: number;
  unverified: number;
  fabricated: number;
}

export interface Timings {
  retrieval: number;
  reasoning: number;
  prediction: number;
  verification: number;
  total: number;
}

export interface ResearchResponse {
  id: string;
  mode: ResearchMode;
  query: string;
  facts: string;
  retrieval: Retrieval;
  analysis: Analysis;
  prediction: Prediction;
  answer_markdown: string;
  citations: CitationCheck[];
  verification_summary: VerificationSummary;
  timings_ms: Timings;
}

/**
 * Run the full research pipeline. No client-side timeout: the local LLM can
 * take several minutes. Throws an Error carrying the server's message on failure.
 */
export async function runResearch(
  req: ResearchRequest,
  signal?: AbortSignal
): Promise<ResearchResponse> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/research`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new Error(
      `Could not reach the CaseLedger API at ${API_BASE}. Is the backend/engine running?`
    );
  }

  if (!res.ok) {
    let message = `Request failed with status ${res.status}`;
    try {
      const body = await res.json();
      const detail = body?.error ?? body?.detail;
      if (typeof detail === "string") message = detail;
      else if (detail) message = JSON.stringify(detail);
    } catch {
      // non-JSON error body; keep default message
    }
    throw new Error(message);
  }

  return (await res.json()) as ResearchResponse;
}
