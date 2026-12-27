"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Database,
  ExternalLink,
  FileText,
  Gavel,
  Layers,
  Loader2,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import {
  API_BASE,
  runResearch,
  type CitationCheck,
  type CitationStatus,
  type ResearchMode,
  type ResearchResponse,
  type RetrievedChunk,
} from "@/utils/api";

/* ------------------------------------------------------------------ */
/* Static data                                                         */
/* ------------------------------------------------------------------ */

const EXAMPLES: { label: string; facts: string; query: string }[] = [
  {
    label: "S.302 IPC · last-seen theory",
    facts:
      "The appellant was convicted under Section 302 IPC for the murder of his co-worker and sentenced to life imprisonment. There is no eyewitness. The prosecution relies on circumstantial evidence: (i) two witnesses say they last saw the deceased with the appellant near a canal at about 9 pm; (ii) the body was recovered from the canal two days later; (iii) a blood-stained shirt was allegedly recovered at the appellant's instance under Section 27 of the Evidence Act, but the FSL report could not determine the blood group; (iv) the alleged motive is a petty monetary dispute. The post-mortem places the time of death 24-36 hours before recovery, leaving a gap of over a day between the last sighting and death. The High Court affirmed the conviction.",
    query:
      "Can a conviction under Section 302 IPC be sustained on the last-seen theory when there is a significant time gap between the last sighting and the death, and the chain of circumstantial evidence is incomplete?",
  },
  {
    label: "S.138 NI Act · notice not served",
    facts:
      "The complainant, a supplier, received a cheque of Rs. 4,50,000 from the accused firm towards outstanding dues. The cheque was dishonoured with the remark 'funds insufficient'. The complainant sent a statutory demand notice by registered post to the accused's old business address; it was returned with the endorsement 'addressee left'. No notice was sent to the accused's current address, although it was known to the complainant from later invoices. The complaint was filed after 45 days. The Magistrate convicted the accused; the Sessions Court reversed, holding that notice under Section 138(b) was never served.",
    query:
      "Is a complaint under Section 138 of the Negotiable Instruments Act maintainable when the statutory demand notice was sent to an outdated address and returned unserved, and can deemed service be presumed?",
  },
  {
    label: "S.498A IPC · anticipatory bail",
    facts:
      "The applicant is the husband's elder sister, married and living in a different city for the last eight years. The wife has lodged an FIR under Sections 498A and 406 IPC and Sections 3 and 4 of the Dowry Prohibition Act against the husband and five relatives, alleging demands for a car and cash. The allegations against the applicant are general and omnibus, with no specific date or incident attributed to her. The applicant has joined the investigation when called and has no criminal antecedents. The Sessions Court rejected her anticipatory bail application.",
    query:
      "Should anticipatory bail under Section 438 CrPC be granted to a distant relative of the husband in a Section 498A IPC dowry-harassment case where the allegations against her are vague and general?",
  },
];

const STAGES = [
  {
    key: "retrieval",
    title: "Hybrid retrieval",
    desc: "Dense + BM25 search over Supreme Court judgments, cross-encoder rerank",
    icon: Database,
    until: 12,
  },
  {
    key: "reasoning",
    title: "Multi-hop reasoning",
    desc: "Issues → applicable law → precedents",
    icon: Brain,
    until: 70,
  },
  {
    key: "prediction",
    title: "Verdict & confidence",
    desc: "Self-consistency sampling across independent reasoning paths",
    icon: Gavel,
    until: 120,
  },
  {
    key: "verification",
    title: "Citation verification",
    desc: "Checking every cited case against the judgment corpus",
    icon: ShieldCheck,
    until: Infinity,
  },
] as const;

const STATUS_STYLES: Record<
  CitationStatus,
  { label: string; badge: string; ring: string; icon: typeof ShieldCheck; text: string }
> = {
  VERIFIED: {
    label: "VERIFIED",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    ring: "border-emerald-500/25",
    icon: ShieldCheck,
    text: "text-emerald-300",
  },
  UNVERIFIED: {
    label: "UNVERIFIED",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    ring: "border-amber-500/25",
    icon: ShieldAlert,
    text: "text-amber-300",
  },
  FABRICATED: {
    label: "FABRICATED",
    badge: "bg-red-500/15 text-red-300 border-red-500/40",
    ring: "border-red-500/30",
    icon: ShieldX,
    text: "text-red-300",
  },
};

const VERDICT_STYLES: Record<string, { text: string; bg: string; border: string }> = {
  ALLOWED: {
    text: "text-emerald-300",
    bg: "bg-emerald-500/10",
    border: "border-emerald-500/40",
  },
  DISMISSED: {
    text: "text-red-300",
    bg: "bg-red-500/10",
    border: "border-red-500/40",
  },
  PARTLY_ALLOWED: {
    text: "text-amber-300",
    bg: "bg-amber-500/10",
    border: "border-amber-500/40",
  },
  UNCERTAIN: {
    text: "text-gray-300",
    bg: "bg-gray-500/10",
    border: "border-gray-500/40",
  },
};

const ROLE_STYLES: Record<string, string> = {
  facts: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  issue: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  precedent: "bg-[#E3B448]/15 text-[#E3B448] border-[#E3B448]/30",
  ratio: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  statute: "bg-teal-500/15 text-teal-300 border-teal-500/30",
  argument: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  cdiscource: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  cdiscourse: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

function roleClass(role: string) {
  const key = (role || "").toLowerCase().replace(/[^a-z]/g, "");
  for (const k of Object.keys(ROLE_STYLES)) {
    if (key.startsWith(k)) return ROLE_STYLES[k];
  }
  return "bg-white/5 text-gray-300 border-white/15";
}

const pct = (v: number | undefined | null) =>
  Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 100);

const fmtSec = (ms: number | undefined) =>
  typeof ms === "number" && isFinite(ms) ? `${(ms / 1000).toFixed(1)}s` : "—";

function confidenceColor(p: number) {
  if (p >= 70) return "#34d399";
  if (p >= 45) return "#E3B448";
  return "#f87171";
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

function Card({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay }}
      className={`relative bg-gradient-to-br from-[#1A1A1A] to-black rounded-2xl shadow-xl border border-[#CD9A3C]/20 ${className}`}
    >
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-px bg-gradient-to-r from-transparent via-[#E3B448]/80 to-transparent" />
      {children}
    </motion.div>
  );
}

function SectionTitle({
  icon: Icon,
  children,
  right,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 mb-5">
      <span className="h-6 w-1 bg-[#E3B448] rounded-full" />
      <Icon className="h-5 w-5 text-[#E3B448]" />
      <h2 className="text-xl font-serif font-medium text-white">{children}</h2>
      {right && <div className="ml-auto">{right}</div>}
    </div>
  );
}

function ConfidenceRing({ value }: { value: number }) {
  const p = pct(value);
  const r = 62;
  const c = 2 * Math.PI * r;
  const color = confidenceColor(p);
  return (
    <div className="relative w-40 h-40 shrink-0">
      <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
        <circle cx="80" cy="80" r={r} stroke="rgba(255,255,255,0.08)" strokeWidth="12" fill="none" />
        <motion.circle
          cx="80"
          cy="80"
          r={r}
          stroke={color}
          strokeWidth="12"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - p / 100) }}
          transition={{ duration: 1.2, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-bold text-white tabular-nums">{p}%</span>
        <span className="text-[11px] uppercase tracking-[0.2em] text-gray-400 mt-1">
          confidence
        </span>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: CitationStatus }) {
  const s = STATUS_STYLES[status] ?? STATUS_STYLES.UNVERIFIED;
  const Icon = s.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold tracking-wider ${s.badge}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {s.label}
    </span>
  );
}

function RoleBadge({ role }: { role: string }) {
  if (!role) return null;
  return (
    <span className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-medium ${roleClass(role)}`}>
      {role}
    </span>
  );
}

const markdownComponents: React.ComponentProps<typeof ReactMarkdown>["components"] = {
  p: ({ children }) => <p className="mb-6 text-gray-200 leading-relaxed">{children}</p>,
  h1: ({ children }) => (
    <h1 className="text-2xl font-serif font-bold mb-6 text-[#E3B448]">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-xl font-serif font-bold mb-4 text-[#E3B448]">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-lg font-serif font-bold mb-3 text-[#E3B448]/90">{children}</h3>
  ),
  ul: ({ children }) => (
    <ul className="list-disc list-inside mb-6 space-y-2 text-gray-200">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal list-inside mb-6 space-y-2 text-gray-200">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="border-l-4 border-[#E3B448]/40 pl-4 italic my-4 text-gray-300">
      {children}
    </blockquote>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-[#E3B448]/80">{children}</strong>
  ),
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[#E3B448] underline hover:text-[#E3B448]/80 transition-colors"
    >
      {children}
    </a>
  ),
};

/* ------------------------------------------------------------------ */
/* Progress indicator                                                  */
/* ------------------------------------------------------------------ */

function PipelineProgress({
  elapsed,
  mode,
  onCancel,
}: {
  elapsed: number;
  mode: ResearchMode;
  onCancel: () => void;
}) {
  const active = STAGES.findIndex((s) => elapsed < s.until);
  return (
    <Card className="p-6 md:p-8">
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <Loader2 className="h-5 w-5 text-[#E3B448] animate-spin" />
        <h2 className="text-xl font-serif text-white">
          Running {mode === "caseledger" ? "CaseLedger" : "Baseline RAG"} pipeline
        </h2>
        <span className="ml-auto inline-flex items-center gap-1.5 text-sm text-gray-300 tabular-nums">
          <Timer className="h-4 w-4 text-[#E3B448]" />
          {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
        </span>
      </div>

      <ol className="space-y-3">
        {STAGES.map((s, i) => {
          const done = i < active;
          const current = i === active;
          const Icon = s.icon;
          return (
            <li
              key={s.key}
              className={`flex items-start gap-4 p-4 rounded-xl border transition-all ${
                current
                  ? "border-[#E3B448]/50 bg-[#E3B448]/10"
                  : done
                  ? "border-emerald-500/20 bg-emerald-500/5"
                  : "border-white/5 bg-white/[0.02]"
              }`}
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                  current
                    ? "border-[#E3B448] text-[#E3B448]"
                    : done
                    ? "border-emerald-400/60 text-emerald-300"
                    : "border-white/10 text-gray-500"
                }`}
              >
                {done ? (
                  <Check className="h-4 w-4" />
                ) : current ? (
                  <Icon className="h-4 w-4 animate-pulse" />
                ) : (
                  <Icon className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0">
                <p
                  className={`font-medium ${
                    current ? "text-[#E3B448]" : done ? "text-emerald-200" : "text-gray-400"
                  }`}
                >
                  {i + 1}. {s.title}
                </p>
                <p className="text-sm text-gray-400">{s.desc}</p>
              </div>
              {current && (
                <span className="ml-auto self-center text-xs text-[#E3B448]/80 whitespace-nowrap">
                  in progress…
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-6 h-1 w-full overflow-hidden rounded-full bg-white/5">
        <motion.div
          className="h-full w-1/3 bg-gradient-to-r from-transparent via-[#E3B448] to-transparent"
          animate={{ x: ["-100%", "300%"] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
        />
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-400">
        <span>
          The language model runs locally — a full analysis typically takes 1–3 minutes.
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-gray-400 hover:text-red-300 transition-colors"
        >
          <X className="h-4 w-4" /> Cancel
        </button>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Result sections                                                     */
/* ------------------------------------------------------------------ */

function VerdictCard({ result }: { result: ResearchResponse }) {
  const pred = result.prediction;
  if (!pred) return null;
  const vs = VERDICT_STYLES[pred.verdict] ?? VERDICT_STYLES.UNCERTAIN;
  const samples = pred.samples ?? [];
  const agreeCount = samples.filter((s) => s === pred.verdict).length;

  return (
    <Card className="p-6 md:p-8">
      <SectionTitle icon={Gavel}>Predicted Outcome</SectionTitle>
      <div className="flex flex-col md:flex-row md:items-center gap-8">
        <ConfidenceRing value={pred.confidence} />
        <div className="flex-1 min-w-0">
          <span
            className={`inline-flex items-center px-4 py-1.5 rounded-lg border text-lg font-serif font-semibold ${vs.text} ${vs.bg} ${vs.border}`}
          >
            {pred.verdict_label || pred.verdict.replace("_", " ")}
          </span>
          {pred.summary && (
            <p className="mt-4 text-gray-200 leading-relaxed">{pred.summary}</p>
          )}
          <p className="mt-4 text-sm text-gray-400">
            model-stated{" "}
            <span className="text-white font-medium">{pct(pred.stated_confidence)}%</span>
            {samples.length > 0 && (
              <>
                {" · "}self-consistency agreement{" "}
                <span className="text-white font-medium">{pct(pred.agreement)}%</span>{" "}
                ({agreeCount}/{samples.length} samples)
              </>
            )}
          </p>
          {samples.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {samples.map((s, i) => {
                const st = VERDICT_STYLES[s] ?? VERDICT_STYLES.UNCERTAIN;
                return (
                  <span
                    key={i}
                    title={`Sample ${i + 1}`}
                    className={`px-2 py-0.5 rounded-full border text-[11px] font-medium ${st.text} ${st.bg} ${st.border}`}
                  >
                    {s.replace("_", " ")}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

function CitationItem({ c }: { c: CitationCheck }) {
  const [open, setOpen] = useState(false);
  const s = STATUS_STYLES[c.status] ?? STATUS_STYLES.UNVERIFIED;
  return (
    <li className={`rounded-xl border ${s.ring} bg-black/50 p-4`}>
      <div className="flex flex-wrap items-start gap-3">
        <StatusBadge status={c.status} />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-white leading-snug">{c.case_name || "Unnamed case"}</p>
          {c.citation && <p className="text-xs text-gray-400 mt-0.5">{c.citation}</p>}
        </div>
      </div>
      {c.proposition && (
        <p className="mt-3 text-sm text-gray-300">
          <span className="text-gray-500">Cited for: </span>
          {c.proposition}
        </p>
      )}
      {c.explanation && <p className={`mt-2 text-sm ${s.text}`}>{c.explanation}</p>}

      {(c.evidence || c.matched_case) && (
        <div className="mt-3">
          <div className="flex flex-wrap items-center gap-4">
            {c.evidence && (
              <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className="inline-flex items-center gap-1 text-xs text-[#E3B448] hover:text-[#E3B448]/80"
              >
                <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />
                {open ? "Hide" : "Show"} evidence passage
              </button>
            )}
            {c.matched_case?.url && (
              <a
                href={c.matched_case.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-gray-300 hover:text-[#E3B448]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {c.matched_case.case_name || "Matched judgment"}
                {c.matched_case.year ? ` (${c.matched_case.year})` : ""}
              </a>
            )}
          </div>
          <AnimatePresence initial={false}>
            {open && c.evidence && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] p-3">
                  <div className="flex items-center gap-2 mb-2">
                    <RoleBadge role={c.evidence.role} />
                    <span className="text-[11px] text-gray-500">
                      match score {c.evidence.score?.toFixed?.(3) ?? c.evidence.score}
                    </span>
                  </div>
                  <p className="text-sm text-gray-300 leading-relaxed whitespace-pre-line">
                    “{c.evidence.text}”
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </li>
  );
}

function CitationPanel({ result }: { result: ResearchResponse }) {
  const citations = result.citations ?? [];
  const sum = result.verification_summary ?? {
    total: citations.length,
    verified: citations.filter((c) => c.status === "VERIFIED").length,
    unverified: citations.filter((c) => c.status === "UNVERIFIED").length,
    fabricated: citations.filter((c) => c.status === "FABRICATED").length,
  };
  const stats = [
    { label: "Verified", n: sum.verified, cls: "text-emerald-300 border-emerald-500/30 bg-emerald-500/5" },
    { label: "Unverified", n: sum.unverified, cls: "text-amber-300 border-amber-500/30 bg-amber-500/5" },
    { label: "Fabricated", n: sum.fabricated, cls: "text-red-300 border-red-500/30 bg-red-500/5" },
  ];
  return (
    <Card className="p-6 md:p-8" delay={0.1}>
      <SectionTitle
        icon={ShieldCheck}
        right={<span className="text-sm text-gray-400">{sum.total} citation{sum.total === 1 ? "" : "s"} checked</span>}
      >
        Citation Verification
      </SectionTitle>
      <div className="grid grid-cols-3 gap-3 mb-6">
        {stats.map((s) => (
          <div key={s.label} className={`rounded-xl border p-4 text-center ${s.cls}`}>
            <div className="text-3xl font-bold tabular-nums">{s.n}</div>
            <div className="text-xs uppercase tracking-wider mt-1 opacity-80">{s.label}</div>
          </div>
        ))}
      </div>
      {citations.length === 0 ? (
        <p className="text-sm text-gray-400">No case citations were extracted from the answer.</p>
      ) : (
        <ul className="space-y-3">
          {citations.map((c, i) => (
            <CitationItem key={c.id || i} c={c} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function ReasoningSteps({ result }: { result: ResearchResponse }) {
  const issues = result.analysis?.issues ?? [];
  return (
    <Card className="p-6 md:p-8" delay={0.15}>
      <SectionTitle icon={Brain}>Multi-hop Reasoning</SectionTitle>
      {issues.length === 0 ? (
        <p className="text-sm text-gray-400">
          {result.mode === "baseline"
            ? "Baseline RAG answers in a single pass — no structured issue decomposition."
            : "No structured issues were returned for this query."}
        </p>
      ) : (
        <ol className="relative">
          {issues.map((iss, i) => (
            <li key={i} className="relative pl-12 pb-8 last:pb-0">
              {i < issues.length - 1 && (
                <span className="absolute left-[15px] top-9 bottom-0 w-px bg-gradient-to-b from-[#E3B448]/60 to-[#E3B448]/5" />
              )}
              <span className="absolute left-0 top-0 flex h-8 w-8 items-center justify-center rounded-full border border-[#E3B448]/60 bg-[#E3B448]/10 text-sm font-semibold text-[#E3B448]">
                {i + 1}
              </span>
              <p className="font-serif text-lg text-white leading-snug">{iss.issue}</p>

              {iss.applicable_law?.length > 0 && (
                <div className="mt-3">
                  <p className="text-[11px] uppercase tracking-wider text-gray-500 mb-1.5">
                    Applicable law
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {iss.applicable_law.map((law, j) => (
                      <span
                        key={j}
                        className="px-2.5 py-1 rounded-md border border-teal-500/30 bg-teal-500/10 text-xs text-teal-200"
                      >
                        {law}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {iss.precedents?.length > 0 && (
                <div className="mt-3">
                  <p className="text-[11px] uppercase tracking-wider text-gray-500 mb-1.5">
                    Precedents
                  </p>
                  <ul className="space-y-1.5">
                    {iss.precedents.map((p, j) => (
                      <li key={j} className="text-sm text-gray-300 flex gap-2">
                        <BookOpen className="h-4 w-4 mt-0.5 shrink-0 text-[#E3B448]/70" />
                        <span>
                          <span className="text-[#E3B448]">{p.case_name}</span>
                          {p.citation && <span className="text-gray-500"> · {p.citation}</span>}
                          {p.proposition && <span className="text-gray-400"> — {p.proposition}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {iss.reasoning && (
                <p className="mt-3 text-sm text-gray-300 leading-relaxed border-l-2 border-[#E3B448]/30 pl-3">
                  {iss.reasoning}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function SourceItem({ ch }: { ch: RetrievedChunk }) {
  const [expanded, setExpanded] = useState(false);
  const long = (ch.text || "").length > 320;
  return (
    <li className="rounded-xl border border-white/10 bg-black/50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-serif text-white">{ch.case_name || ch.doc_id}</p>
        {ch.year && <span className="text-xs text-gray-400">({ch.year})</span>}
        <RoleBadge role={ch.role} />
        <span className="ml-auto text-[11px] text-gray-500 tabular-nums">
          score {typeof ch.score === "number" ? ch.score.toFixed(3) : ch.score}
        </span>
      </div>
      {ch.citation && <p className="text-xs text-gray-500 mt-0.5">{ch.citation}</p>}
      <p className="mt-2 text-sm text-gray-300 leading-relaxed whitespace-pre-line">
        {expanded || !long ? ch.text : `${ch.text.slice(0, 320)}…`}
      </p>
      <div className="mt-2 flex items-center gap-4">
        {long && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="text-xs text-[#E3B448] hover:text-[#E3B448]/80"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
        {ch.url && (
          <a
            href={ch.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-gray-300 hover:text-[#E3B448]"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open judgment
          </a>
        )}
      </div>
    </li>
  );
}

function SourcesPanel({ result }: { result: ResearchResponse }) {
  const [open, setOpen] = useState(false);
  const chunks = result.retrieval?.chunks ?? [];
  return (
    <Card className="p-6 md:p-8" delay={0.25}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-3 text-left"
      >
        <span className="h-6 w-1 bg-[#E3B448] rounded-full" />
        <Layers className="h-5 w-5 text-[#E3B448]" />
        <h2 className="text-xl font-serif font-medium text-white">Retrieved Sources</h2>
        <span className="text-sm text-gray-400">
          {chunks.length} passages{result.retrieval?.method ? ` · ${result.retrieval.method}` : ""}
        </span>
        <ChevronDown
          className={`ml-auto h-5 w-5 text-[#E3B448] transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            {chunks.length === 0 ? (
              <p className="mt-5 text-sm text-gray-400">No passages were retrieved.</p>
            ) : (
              <ul className="mt-5 space-y-3">
                {chunks.map((ch, i) => (
                  <SourceItem key={`${ch.doc_id}-${i}`} ch={ch} />
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

function ResearchInner() {
  const searchParams = useSearchParams();
  const [facts, setFacts] = useState("");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<ResearchMode>("caseledger");
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResearchResponse | null>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  // Prefill the question from ?q=
  useEffect(() => {
    const q = searchParams.get("q");
    if (q) setQuery(q);
    const y = searchParams.get("year");
    if (y && /^\d{4}$/.test(y)) {
      setYearFrom(y);
      setYearTo(y);
    }
  }, [searchParams]);

  // Elapsed-time ticker while loading
  useEffect(() => {
    if (!loading) return;
    const start = Date.now();
    setElapsed(0);
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => clearInterval(t);
  }, [loading]);

  // Abort in-flight request on unmount
  useEffect(() => () => abortRef.current?.abort(), []);

  const saveRecent = (r: ResearchResponse) => {
    try {
      const recent = JSON.parse(localStorage.getItem("recentSearches") || "[]");
      const list = Array.isArray(recent) ? recent : [];
      list.unshift({
        id: r.id || Date.now().toString(),
        query: r.query || query,
        date: new Date().toISOString(),
        response:
          r.answer_markdown ||
          r.prediction?.summary ||
          r.prediction?.verdict_label ||
          "",
      });
      localStorage.setItem("recentSearches", JSON.stringify(list.slice(0, 10)));
    } catch (e) {
      console.error("Failed to store recent search", e);
    }
  };

  const handleSaveCase = () => {
    if (!result) return;
    try {
      const existing = JSON.parse(localStorage.getItem("savedCases") || "[]");
      const list = Array.isArray(existing) ? existing : [];
      const id = result.id || Date.now().toString();
      if (!list.some((c: { id: string }) => c.id === id)) {
        list.unshift({
          id,
          query: result.query || query,
          analysis: result.answer_markdown || result.prediction?.summary || "",
          date: new Date().toISOString(),
          sourcesCount: result.retrieval?.chunks?.length ?? 0,
        });
        localStorage.setItem("savedCases", JSON.stringify(list));
      }
      setSaved(true);
    } catch (e) {
      console.error("Failed to save case", e);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facts.trim() && !query.trim()) {
      setError("Please describe the case facts and/or enter a legal question.");
      return;
    }
    const filters: { year_from?: number; year_to?: number } = {};
    if (yearFrom) filters.year_from = Number(yearFrom);
    if (yearTo) filters.year_to = Number(yearTo);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setError(null);
    setResult(null);
    setSaved(false);
    setLoading(true);
    try {
      const r = await runResearch(
        {
          facts: facts.trim(),
          query: query.trim(),
          mode,
          ...(Object.keys(filters).length ? { filters } : {}),
        },
        controller.signal
      );
      setResult(r);
      saveRecent(r);
      setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const copyAnswer = async () => {
    if (!result?.answer_markdown) return;
    try {
      await navigator.clipboard.writeText(result.answer_markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const inputCls =
    "w-full bg-black/60 border border-[#CD9A3C]/25 rounded-xl px-4 py-3 text-gray-100 placeholder:text-gray-500 focus:outline-none focus:border-[#E3B448]/70 focus:ring-2 focus:ring-[#E3B448]/20 transition-colors";

  return (
    <div className="min-h-screen bg-black text-white pb-16 pt-24">
      <div className="fixed inset-0 pointer-events-none bg-[radial-gradient(circle_at_top_right,_var(--tw-gradient-stops))] from-[#CD9A3C]/20 via-black to-black opacity-80" />
      <div className="fixed inset-0 pointer-events-none bg-[radial-gradient(circle_at_bottom_left,_var(--tw-gradient-stops))] from-[#E3B448]/10 via-black to-black opacity-80" />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="mb-10 text-center"
        >
          <span className="uppercase tracking-[0.3em] text-[#E3B448]/90 text-xs">CaseLedger</span>
          <h1 className="mt-2 text-3xl md:text-4xl font-serif font-bold text-white">
            Verified Legal Research
          </h1>
          <p className="mt-3 text-gray-300 max-w-2xl mx-auto">
            Citation and outcome intelligence for Indian case law — grounded in Supreme Court
            judgments, with every cited precedent independently verified.
          </p>
          <div className="mt-4 mx-auto h-px w-48 bg-gradient-to-r from-transparent via-[#E3B448]/80 to-transparent" />
        </motion.div>

        {/* Form */}
        <Card className="p-6 md:p-8 mb-8">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#E3B448]" />
              <span className="text-sm text-gray-400 mr-1">Try an example:</span>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setFacts(ex.facts);
                    setQuery(ex.query);
                  }}
                  className="px-3 py-1.5 rounded-full border border-[#E3B448]/30 bg-[#E3B448]/10 text-xs text-[#E3B448] hover:bg-[#E3B448]/20 transition-colors disabled:opacity-50"
                >
                  {ex.label}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="facts" className="flex items-center gap-2 text-sm font-medium text-gray-200 mb-2">
                <FileText className="h-4 w-4 text-[#E3B448]" /> Case facts
              </label>
              <textarea
                id="facts"
                value={facts}
                onChange={(e) => setFacts(e.target.value)}
                rows={8}
                disabled={loading}
                placeholder="Describe the facts: parties, events, evidence, charges/sections invoked, and the procedural history so far…"
                className={`${inputCls} resize-y leading-relaxed`}
              />
            </div>

            <div>
              <label htmlFor="query" className="flex items-center gap-2 text-sm font-medium text-gray-200 mb-2">
                <Search className="h-4 w-4 text-[#E3B448]" /> Legal question
              </label>
              <input
                id="query"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                disabled={loading}
                placeholder="e.g. Can a conviction rest solely on the last-seen theory?"
                className={inputCls}
              />
            </div>

            <div className="flex flex-col lg:flex-row lg:items-end gap-5">
              <div>
                <p className="text-sm font-medium text-gray-200 mb-2">Mode</p>
                <div className="inline-flex rounded-xl border border-[#CD9A3C]/25 bg-black/60 p-1">
                  {(
                    [
                      { v: "caseledger", label: "CaseLedger (verified)", icon: ShieldCheck },
                      { v: "baseline", label: "Baseline RAG (unverified)", icon: Layers },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    const activeMode = mode === m.v;
                    return (
                      <button
                        key={m.v}
                        type="button"
                        disabled={loading}
                        onClick={() => setMode(m.v)}
                        className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg text-sm transition-colors ${
                          activeMode
                            ? "bg-[#E3B448] text-black font-semibold"
                            : "text-gray-300 hover:text-white"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex gap-3">
                <div>
                  <label htmlFor="yf" className="text-sm font-medium text-gray-200 mb-2 block">
                    Year from
                  </label>
                  <input
                    id="yf"
                    type="number"
                    min={1950}
                    max={2100}
                    value={yearFrom}
                    onChange={(e) => setYearFrom(e.target.value)}
                    disabled={loading}
                    placeholder="Any"
                    className={`${inputCls} w-28 py-2`}
                  />
                </div>
                <div>
                  <label htmlFor="yt" className="text-sm font-medium text-gray-200 mb-2 block">
                    Year to
                  </label>
                  <input
                    id="yt"
                    type="number"
                    min={1950}
                    max={2100}
                    value={yearTo}
                    onChange={(e) => setYearTo(e.target.value)}
                    disabled={loading}
                    placeholder="Any"
                    className={`${inputCls} w-28 py-2`}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="lg:ml-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl bg-gradient-to-r from-[#E3B448] to-[#CD9A3C] text-black font-semibold shadow-lg shadow-[#E3B448]/10 hover:brightness-110 transition disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Scale className="h-5 w-5" />}
                {loading ? "Analysing…" : "Run analysis"}
              </button>
            </div>
          </form>
        </Card>

        {/* Loading */}
        {loading && (
          <div className="mb-8">
            <PipelineProgress elapsed={elapsed} mode={mode} onCancel={handleCancel} />
          </div>
        )}

        {/* Error */}
        {error && !loading && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 rounded-2xl border border-red-500/40 bg-red-500/10 p-5 flex gap-4"
          >
            <AlertTriangle className="h-6 w-6 text-red-300 shrink-0" />
            <div className="min-w-0">
              <p className="font-medium text-red-200">The analysis could not be completed</p>
              <p className="mt-1 text-sm text-red-100/90 break-words">{error}</p>
              <p className="mt-2 text-sm text-gray-400">
                Check that the CaseLedger backend and engine are running and reachable at{" "}
                <code className="text-gray-300">{API_BASE}</code>, then try again.
              </p>
            </div>
          </motion.div>
        )}

        {/* Results */}
        {result && !loading && (
          <div ref={resultsRef} className="space-y-6 scroll-mt-24">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-medium ${
                  result.mode === "baseline"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                    : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                {result.mode === "baseline" ? <Layers className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                {result.mode === "baseline" ? "Baseline RAG (unverified)" : "CaseLedger (verified)"}
              </span>
              <span className="text-sm text-gray-400 line-clamp-1 flex-1 min-w-0">{result.query}</span>
              <button
                type="button"
                onClick={handleSaveCase}
                disabled={saved}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border text-sm transition-colors ${
                  saved
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                    : "border-[#CD9A3C]/30 bg-[#E3B448]/10 text-[#E3B448] hover:bg-[#E3B448]/20"
                }`}
              >
                {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                {saved ? "Saved" : "Save case"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-white/10 text-sm text-gray-300 hover:text-white hover:border-white/20"
              >
                <RotateCcw className="h-4 w-4" /> New query
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <div className="lg:col-span-3 space-y-6">
                <VerdictCard result={result} />
                <ReasoningSteps result={result} />
              </div>
              <div className="lg:col-span-2">
                <CitationPanel result={result} />
              </div>
            </div>

            <Card className="p-6 md:p-8" delay={0.2}>
              <SectionTitle
                icon={BookOpen}
                right={
                  <button
                    type="button"
                    onClick={copyAnswer}
                    className="text-[#E3B448]/70 hover:text-[#E3B448] transition-colors"
                    title="Copy answer"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                }
              >
                Full Legal Analysis
              </SectionTitle>
              <div className="bg-black/60 p-6 rounded-xl border border-[#CD9A3C]/10 shadow-inner">
                {result.answer_markdown ? (
                  <ReactMarkdown components={markdownComponents}>{result.answer_markdown}</ReactMarkdown>
                ) : (
                  <p className="text-gray-400 text-sm">No written analysis was returned.</p>
                )}
              </div>
            </Card>

            <SourcesPanel result={result} />

            {result.timings_ms && (
              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs text-gray-500 pt-2">
                <Clock className="h-3.5 w-3.5" />
                <span>retrieval {fmtSec(result.timings_ms.retrieval)}</span>
                <span>reasoning {fmtSec(result.timings_ms.reasoning)}</span>
                <span>prediction {fmtSec(result.timings_ms.prediction)}</span>
                <span>verification {fmtSec(result.timings_ms.verification)}</span>
                <span className="text-gray-300">total {fmtSec(result.timings_ms.total)}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <style jsx global>{`
        @import url("https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;500;600;700&display=swap");
        .font-serif {
          font-family: "Playfair Display", serif;
        }
      `}</style>
    </div>
  );
}

export default function ResearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-black flex items-center justify-center">
          <Loader2 className="h-8 w-8 text-[#E3B448] animate-spin" />
        </div>
      }
    >
      <ResearchInner />
    </Suspense>
  );
}
