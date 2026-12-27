"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  Copy,
  Database,
  ExternalLink,
  Gavel,
  Layers,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Timer,
  X,
} from "lucide-react";
import Stamp, { STATUS_META } from "@/components/Stamp";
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
    label: "S.498A IPC · anticipatory bail",
    facts:
      "The applicant is the husband's elder sister, married and living in a different city for the last eight years. The wife has lodged an FIR under Sections 498A and 406 IPC and Sections 3 and 4 of the Dowry Prohibition Act against the husband and five relatives, alleging demands for a car and cash. The allegations against the applicant are general and omnibus, with no specific date or incident attributed to her. The applicant has joined the investigation when called and has no criminal antecedents. The Sessions Court rejected her anticipatory bail application.",
    query:
      "Should anticipatory bail under Section 438 CrPC be granted to a distant relative of the husband in a Section 498A IPC dowry-harassment case where the allegations against her are vague and general?",
  },
  {
    label: "S.302 IPC · related eyewitnesses",
    facts:
      "The appellants were convicted under Section 302 read with Section 34 IPC for killing the deceased in a land dispute. The only eyewitnesses are the deceased's brother and son. The FIR was lodged 14 hours after the incident though the police station is 3 km away, and the delay is explained only as the family being in shock. A blood-stained axe was recovered at the instance of one appellant and the FSL confirmed human blood of the same group as the deceased. An independent witness named in the FIR turned hostile. The High Court upheld the conviction.",
    query:
      "Can a murder conviction be sustained on the testimony of related eyewitnesses when the FIR was delayed by 14 hours and the independent witness turned hostile, but a weapon with matching blood was recovered?",
  },
  {
    label: "Criminal appeal · thin facts",
    facts:
      "The appellant was convicted by the trial court. The High Court dismissed his appeal. Some witnesses supported the prosecution and some did not.",
    query: "Will the Supreme Court allow the appeal?",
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

const STATUS_ORDER: CitationStatus[] = ["VERIFIED", "UNVERIFIED", "FABRICATED"];

const pct = (v: number | undefined | null) =>
  Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 100);

const fmtSec = (ms: number | undefined) =>
  typeof ms === "number" && isFinite(ms) ? `${(ms / 1000).toFixed(1)}s` : "—";

const num = (i: number) => String(i + 1).padStart(2, "0");

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

function Panel({
  children,
  className = "",
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      className={`rounded-lg border border-rule bg-surface ${className}`}
    >
      {children}
    </motion.section>
  );
}

function PanelHead({
  icon: Icon,
  children,
  right,
}: {
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-rule px-6 py-4 md:px-8">
      <Icon className="h-[18px] w-[18px] shrink-0 text-brass" />
      <h2 className="font-serif text-[1.45rem] leading-none text-ink">{children}</h2>
      {right && <div className="ml-auto">{right}</div>}
    </div>
  );
}

/** Neutral tag for the rhetorical role of a passage (Facts, Precedent, Reasoning...). */
function RoleTag({ role }: { role: string }) {
  if (!role) return null;
  return (
    <span className="figures inline-flex rounded-[3px] border border-rule-strong px-1.5 py-0.5 text-[0.68rem] uppercase tracking-wider text-ink-2">
      {role}
    </span>
  );
}

function Meter({ value, className = "bg-brass" }: { value: number; className?: string }) {
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-rule">
      <motion.div
        className={`h-full rounded-full ${className}`}
        initial={{ width: 0 }}
        animate={{ width: `${value}%` }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

/** Proportional bar of Verified / Unverified / Fabricated counts. */
function StatusBar({ counts }: { counts: Record<CitationStatus, number> }) {
  const total = STATUS_ORDER.reduce((n, s) => n + counts[s], 0);
  if (total === 0) return null;
  return (
    <div
      className="flex h-2.5 gap-[3px]"
      role="img"
      aria-label={`${counts.VERIFIED} verified, ${counts.UNVERIFIED} unverified, ${counts.FABRICATED} fabricated`}
    >
      {STATUS_ORDER.filter((s) => counts[s] > 0).map((s) => (
        <div
          key={s}
          style={{ width: `${(counts[s] / total) * 100}%` }}
          className={`rounded-[2px] ${STATUS_META[s].bg}`}
        />
      ))}
    </div>
  );
}

const markdownComponents: React.ComponentProps<typeof ReactMarkdown>["components"] = {
  p: ({ children }) => (
    <p className="mb-5 font-serif text-[1.12rem] leading-[1.75] text-ink/90">{children}</p>
  ),
  h1: ({ children }) => (
    <h1 className="mb-4 mt-8 font-serif text-[1.7rem] leading-tight text-ink first:mt-0">{children}</h1>
  ),
  h2: ({ children }) => (
    <h2 className="mb-3 mt-8 font-serif text-[1.45rem] leading-tight text-ink first:mt-0">{children}</h2>
  ),
  h3: ({ children }) => (
    <h3 className="mb-3 mt-7 font-serif text-[1.25rem] leading-tight text-ink first:mt-0">{children}</h3>
  ),
  ul: ({ children }) => (
    <ul className="mb-5 list-disc space-y-2 pl-5 font-serif text-[1.12rem] leading-[1.7] text-ink/90 marker:text-brass">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-5 list-decimal space-y-2 pl-5 font-serif text-[1.12rem] leading-[1.7] text-ink/90 marker:text-brass">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-1">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-5 border-l-2 border-brass/50 pl-5 italic text-ink-2">{children}</blockquote>
  ),
  strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
  a: ({ children, href }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-brass underline decoration-brass/50 underline-offset-4 transition-colors hover:decoration-brass"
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
  const ref = useRef<HTMLDivElement | null>(null);
  // The form is tall, so bring the progress panel into view when a run starts.
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);
  return (
    <Panel>
      <div ref={ref} className="flex flex-wrap items-center gap-3 border-b border-rule px-6 py-4 md:px-8">
        <Loader2 className="h-[18px] w-[18px] animate-spin text-brass" />
        <h2 className="font-serif text-[1.45rem] leading-none text-ink">
          Running {mode === "caseledger" ? "CaseLedger" : "Baseline RAG"} pipeline
        </h2>
        <span className="figures ml-auto inline-flex items-center gap-2 text-sm text-ink-2">
          <Timer className="h-4 w-4 text-ink-3" />
          {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
        </span>
      </div>

      {/* Baseline skips the staged pipeline (one dense search, one model call), so it gets no stage tracker. */}
      {mode === "baseline" ? (
        <p className="px-6 py-6 text-sm leading-relaxed text-ink-2 md:px-8">
          Dense vector search, then a single pass through the language model. No issue analysis or
          confidence sampling in this mode.
        </p>
      ) : (
      <ol className="grid gap-px bg-rule lg:grid-cols-4">
        {STAGES.map((s, i) => {
          const done = i < active;
          const current = i === active;
          const Icon = s.icon;
          return (
            <li
              key={s.key}
              className={`relative bg-surface px-6 py-6 md:px-8 lg:px-6 ${current ? "bg-raised" : ""}`}
            >
              <span
                className={`absolute inset-x-0 top-0 h-0.5 ${
                  current ? "bg-brass" : done ? "bg-verified" : "bg-transparent"
                }`}
              />
              <div className="flex items-center gap-2.5">
                <span
                  className={`figures text-xs ${
                    current ? "text-brass" : done ? "text-verified" : "text-ink-3"
                  }`}
                >
                  {num(i)}
                </span>
                {done ? (
                  <Check className="h-4 w-4 text-verified" />
                ) : (
                  <Icon
                    className={`h-4 w-4 ${current ? "animate-pulse text-brass" : "text-ink-3"}`}
                  />
                )}
                {current && <span className="eyebrow ml-auto text-brass">in progress</span>}
                {done && <span className="eyebrow ml-auto text-verified">done</span>}
              </div>
              <p
                className={`mt-4 font-serif text-xl leading-tight ${
                  current || done ? "text-ink" : "text-ink-3"
                }`}
              >
                {s.title}
              </p>
              <p className={`mt-2 text-sm leading-relaxed ${current || done ? "text-ink-2" : "text-ink-3"}`}>
                {s.desc}
              </p>
            </li>
          );
        })}
      </ol>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule px-6 py-4 text-sm text-ink-3 md:px-8">
        <span>
          The language model runs locally.{" "}
          {mode === "baseline"
            ? "A baseline answer usually takes under a minute."
            : "A full analysis typically takes 1–3 minutes."}
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-ink-2 transition-colors hover:text-fabricated"
        >
          <X className="h-4 w-4" /> Cancel
        </button>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Result sections                                                     */
/* ------------------------------------------------------------------ */

function VerdictCard({ result }: { result: ResearchResponse }) {
  const pred = result.prediction;
  if (!pred) return null;
  const samples = pred.samples ?? [];
  const agreeCount = samples.filter((s) => s === pred.verdict).length;
  const confidence = pct(pred.confidence);
  const uncertain = pred.verdict === "UNCERTAIN";
  // Baseline mode returns no estimate at all; a bare "0%" would read as zero confidence.
  const estimated = !(uncertain && samples.length === 0 && confidence === 0);

  return (
    <Panel>
      <PanelHead icon={Gavel}>Predicted Outcome</PanelHead>
      <div className="grid lg:grid-cols-12">
        {/* Confidence */}
        <div className="border-b border-rule p-6 md:p-8 lg:col-span-3 lg:border-b-0 lg:border-r">
          <p className="eyebrow">Confidence</p>
          {estimated ? (
            <>
              <p className="mt-3 font-serif text-[5.5rem] leading-[0.85] tracking-tight text-ink">
                {confidence}
                <span className="ml-1 text-4xl text-ink-3">%</span>
              </p>
              <div className="mt-5">
                <Meter value={confidence} />
              </div>
              <dl className="mt-6 space-y-3 text-sm">
                <div>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <dt className="text-ink-2">Model-stated</dt>
                    <dd className="figures text-ink">{pct(pred.stated_confidence)}%</dd>
                  </div>
                  <Meter value={pct(pred.stated_confidence)} className="bg-ink-3" />
                </div>
                {samples.length > 0 && (
                  <div>
                    <div className="mb-1.5 flex items-baseline justify-between gap-3">
                      <dt className="text-ink-2">Sample agreement</dt>
                      <dd className="figures text-ink">{pct(pred.agreement)}%</dd>
                    </div>
                    <Meter value={pct(pred.agreement)} className="bg-ink-3" />
                  </div>
                )}
                {typeof pred.grounding === "number" && (
                  <div title="Verified citations count in full, unverified ones for half, fabricated ones for nothing.">
                    <div className="mb-1.5 flex items-baseline justify-between gap-3">
                      <dt className="text-ink-2">Citation grounding</dt>
                      <dd className="figures text-ink">{pct(pred.grounding)}%</dd>
                    </div>
                    <Meter value={pct(pred.grounding)} className="bg-ink-3" />
                  </div>
                )}
              </dl>
            </>
          ) : (
            <>
              <p className="mt-3 font-serif text-[5.5rem] leading-[0.85] tracking-tight text-ink-3">—</p>
              <p className="mt-5 text-sm leading-relaxed text-ink-3">No confidence was estimated for this run.</p>
            </>
          )}
        </div>

        {/* Verdict */}
        <div className={`p-6 md:p-8 ${samples.length > 0 ? "lg:col-span-6" : "lg:col-span-9"}`}>
          <p className="eyebrow">Verdict</p>
          <p
            className={`display mt-3 text-[2rem] leading-[1.12] sm:text-[2.5rem] ${
              uncertain ? "text-ink-2" : "text-ink"
            }`}
          >
            {pred.verdict_label || pred.verdict.replace("_", " ")}
          </p>
          {pred.summary && (
            <p className="mt-5 max-w-xl text-[1.05rem] leading-relaxed text-ink-2">{pred.summary}</p>
          )}
        </div>

        {/* Self-consistency samples */}
        {samples.length > 0 && (
          <div className="border-t border-rule p-6 md:p-8 lg:col-span-3 lg:border-l lg:border-t-0">
            <p className="eyebrow">Self-consistency</p>
            <p className="mt-3 text-sm leading-relaxed text-ink-2">
              <span className="font-serif text-3xl leading-none text-ink">
                {agreeCount} of {samples.length}
              </span>{" "}
              samples agree
            </p>
            <ol className="mt-5 border-t border-rule">
              {samples.map((s, i) => {
                const agrees = s === pred.verdict;
                return (
                  <li
                    key={i}
                    title={`Sample ${i + 1}`}
                    className="figures flex items-center gap-3 border-b border-rule py-2 text-xs uppercase tracking-wider"
                  >
                    <span className="text-ink-3">{num(i)}</span>
                    <span className={agrees ? "text-ink" : "text-ink-3"}>{s.replace("_", " ")}</span>
                    <span
                      className={`ml-auto h-2 w-2 rounded-full ${
                        agrees ? "bg-brass" : "border border-ink-3"
                      }`}
                    />
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    </Panel>
  );
}

function summarise(result: ResearchResponse) {
  const citations = result.citations ?? [];
  return (
    result.verification_summary ?? {
      total: citations.length,
      verified: citations.filter((c) => c.status === "VERIFIED").length,
      unverified: citations.filter((c) => c.status === "UNVERIFIED").length,
      fabricated: citations.filter((c) => c.status === "FABRICATED").length,
    }
  );
}

/** Counts and proportions, shown at the top of the ledger. */
function VerificationSummary({ result }: { result: ResearchResponse }) {
  const sum = summarise(result);
  const counts: Record<CitationStatus, number> = {
    VERIFIED: sum.verified,
    UNVERIFIED: sum.unverified,
    FABRICATED: sum.fabricated,
  };
  return (
    <div className="grid items-end gap-8 border-b border-rule p-6 md:p-8 lg:grid-cols-12">
      <dl className="grid grid-cols-3 lg:col-span-6">
        {STATUS_ORDER.map((s, i) => (
          <div key={s} className={i > 0 ? "border-l border-rule pl-5 md:pl-7" : "pr-5"}>
            <dd className={`font-serif text-[4.25rem] leading-[0.85] tracking-tight ${STATUS_META[s].text}`}>
              {counts[s]}
            </dd>
            <dt className="eyebrow mt-4 text-ink-2">{STATUS_META[s].label}</dt>
          </div>
        ))}
      </dl>
      <div className="lg:col-span-6">
        <StatusBar counts={counts} />
        <p className="mt-4 text-sm leading-relaxed text-ink-3">
          Each cited case is looked up in the knowledge base, and its judgment text is read to
          confirm the claim.
        </p>
      </div>
    </div>
  );
}

function CitationItem({ c, index }: { c: CitationCheck; index: number }) {
  const [open, setOpen] = useState(false);
  const s = STATUS_META[c.status] ?? STATUS_META.UNVERIFIED;
  return (
    <li className="flex border-b border-rule last:border-b-0">
      <span className="figures w-12 shrink-0 border-r border-brass/35 py-6 text-center text-xs text-ink-3 md:w-14">
        {num(index)}
      </span>
      <div className="min-w-0 flex-1 px-5 py-6 md:px-8">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 max-w-3xl">
            <p className="font-serif text-[1.3rem] leading-snug text-ink">
              {c.case_name || "Unnamed case"}
            </p>
            {c.citation && <p className="figures mt-1 text-xs text-ink-3">{c.citation}</p>}
          </div>
          <Stamp status={c.status} className="mt-1" />
        </div>

        {c.proposition && (
          <p className="mt-4 max-w-3xl leading-relaxed text-ink-2">
            <span className="eyebrow mr-2">Cited for</span>
            {c.proposition}
          </p>
        )}
        {c.explanation && (
          <p className={`mt-3 max-w-3xl border-l-2 pl-4 text-sm leading-relaxed text-ink-2 ${s.border}`}>
            {c.explanation}
          </p>
        )}

        {(c.evidence || c.matched_case) && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              {c.evidence && (
                <button
                  type="button"
                  onClick={() => setOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 text-sm text-ink underline decoration-rule-strong underline-offset-4 transition-colors hover:decoration-ink"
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
                  className="inline-flex items-center gap-1.5 text-sm text-ink-2 transition-colors hover:text-ink"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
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
                  <div className="mt-4 max-w-3xl rounded-md border border-rule bg-bg p-5">
                    <div className="mb-3 flex items-center gap-3">
                      <RoleTag role={c.evidence.role} />
                      <span className="figures text-xs text-ink-3">
                        match score {c.evidence.score?.toFixed?.(3) ?? c.evidence.score}
                      </span>
                    </div>
                    <p className="whitespace-pre-line font-serif text-[1.05rem] leading-relaxed text-ink-2">
                      “{c.evidence.text}”
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </li>
  );
}

function CitationLedger({ result }: { result: ResearchResponse }) {
  const citations = result.citations ?? [];
  const total = summarise(result).total;
  return (
    <Panel delay={0.1}>
      <PanelHead
        icon={ShieldCheck}
        right={
          <span className="figures text-xs text-ink-3">
            {total} citation{total === 1 ? "" : "s"} checked
          </span>
        }
      >
        Citation Verification
      </PanelHead>
      <VerificationSummary result={result} />
      {citations.length === 0 ? (
        <p className="p-6 text-sm text-ink-3 md:p-8">
          No case citations were extracted from the answer.
        </p>
      ) : (
        <ol>
          {citations.map((c, i) => (
            <CitationItem key={c.id || i} c={c} index={i} />
          ))}
        </ol>
      )}
    </Panel>
  );
}

function ReasoningSteps({ result }: { result: ResearchResponse }) {
  const issues = result.analysis?.issues ?? [];
  return (
    <Panel delay={0.15}>
      <PanelHead icon={Brain}>Multi-hop Reasoning</PanelHead>
      {issues.length === 0 ? (
        <p className="p-6 text-sm text-ink-3 md:p-8">
          {result.mode === "baseline"
            ? "Baseline RAG answers in a single pass, with no structured issue decomposition."
            : "No structured issues were returned for this query."}
        </p>
      ) : (
        <ol>
          {issues.map((iss, i) => (
            <li
              key={i}
              className="grid gap-x-8 gap-y-4 border-b border-rule px-6 py-7 last:border-b-0 md:grid-cols-12 md:px-8"
            >
              <div className="md:col-span-5">
                <p className="figures text-xs text-brass">Issue {num(i)}</p>
                <p className="mt-2 font-serif text-[1.35rem] leading-snug text-ink">{iss.issue}</p>

                {iss.applicable_law?.length > 0 && (
                  <div className="mt-5">
                    <p className="eyebrow mb-2">Applicable law</p>
                    <div className="flex flex-wrap gap-1.5">
                      {iss.applicable_law.map((law, j) => (
                        <span
                          key={j}
                          className="rounded-[3px] border border-rule-strong px-2 py-1 text-xs text-ink-2"
                        >
                          {law}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-7">
                {iss.precedents?.length > 0 && (
                  <div>
                    <p className="eyebrow mb-2">Precedents</p>
                    <ul className="space-y-3">
                      {iss.precedents.map((p, j) => (
                        <li key={j} className="border-l border-brass/35 pl-4 text-sm leading-relaxed">
                          <span className="font-serif text-[1.05rem] text-ink">{p.case_name}</span>
                          {p.citation && (
                            <span className="figures ml-2 text-xs text-ink-3">{p.citation}</span>
                          )}
                          {p.proposition && <span className="mt-1 block text-ink-2">{p.proposition}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {iss.reasoning && (
                  <div className={iss.precedents?.length > 0 ? "mt-5" : ""}>
                    <p className="eyebrow mb-2">Reasoning</p>
                    <p className="leading-relaxed text-ink-2">{iss.reasoning}</p>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function SourceItem({ ch, index }: { ch: RetrievedChunk; index: number }) {
  const [expanded, setExpanded] = useState(false);
  const long = (ch.text || "").length > 320;
  return (
    <li className="flex border-b border-rule last:border-b-0">
      <span className="figures w-12 shrink-0 border-r border-rule py-5 text-center text-xs text-ink-3 md:w-14">
        {num(index)}
      </span>
      <div className="min-w-0 flex-1 px-5 py-5 md:px-8">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="font-serif text-[1.15rem] leading-snug text-ink">{ch.case_name || ch.doc_id}</p>
          {ch.year && <span className="figures text-xs text-ink-3">({ch.year})</span>}
          <RoleTag role={ch.role} />
          <span className="figures ml-auto text-xs text-ink-3">
            score {typeof ch.score === "number" ? ch.score.toFixed(3) : ch.score}
          </span>
        </div>
        {ch.citation && <p className="figures mt-1 text-xs text-ink-3">{ch.citation}</p>}
        <p className="mt-3 max-w-4xl whitespace-pre-line font-serif text-[1.02rem] leading-relaxed text-ink-2">
          {expanded || !long ? ch.text : `${ch.text.slice(0, 320)}…`}
        </p>
        <div className="mt-3 flex items-center gap-6">
          {long && (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="text-sm text-ink underline decoration-rule-strong underline-offset-4 transition-colors hover:decoration-ink"
            >
              {expanded ? "Show less" : "Show more"}
            </button>
          )}
          {ch.url && (
            <a
              href={ch.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm text-ink-2 transition-colors hover:text-ink"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open judgment
            </a>
          )}
        </div>
      </div>
    </li>
  );
}

function SourcesPanel({ result }: { result: ResearchResponse }) {
  const [open, setOpen] = useState(false);
  const chunks = result.retrieval?.chunks ?? [];
  return (
    <Panel delay={0.25}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`flex w-full flex-wrap items-center gap-3 px-6 py-4 text-left md:px-8 ${
          open ? "border-b border-rule" : ""
        }`}
      >
        <Layers className="h-[18px] w-[18px] shrink-0 text-brass" />
        <h2 className="font-serif text-[1.45rem] leading-none text-ink">Retrieved Sources</h2>
        <span className="figures text-xs text-ink-3">
          {chunks.length} passages{result.retrieval?.method ? ` · ${result.retrieval.method}` : ""}
        </span>
        <ChevronDown
          className={`ml-auto h-5 w-5 text-ink-2 transition-transform ${open ? "rotate-180" : ""}`}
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
              <p className="p-6 text-sm text-ink-3 md:p-8">No passages were retrieved.</p>
            ) : (
              <ol>
                {chunks.map((ch, i) => (
                  <SourceItem key={`${ch.doc_id}-${i}`} ch={ch} index={i} />
                ))}
              </ol>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </Panel>
  );
}

const TIMING_STAGES = [
  { key: "retrieval", label: "Retrieval", cls: "bg-ink-3" },
  { key: "reasoning", label: "Reasoning", cls: "bg-ink-2" },
  { key: "prediction", label: "Prediction", cls: "bg-brass" },
  { key: "verification", label: "Verification", cls: "bg-brass-deep" },
] as const;

/** Where the time went, drawn to scale. */
function TimingsBar({ timings }: { timings: NonNullable<ResearchResponse["timings_ms"]> }) {
  const parts = TIMING_STAGES.map((s) => ({ ...s, ms: Number(timings[s.key]) || 0 }));
  const sum = parts.reduce((n, p) => n + p.ms, 0);
  return (
    <div className="pt-2">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <p className="eyebrow">Where the time went</p>
        <p className="figures text-sm text-ink">total {fmtSec(timings.total)}</p>
      </div>
      {sum > 0 && (
        <div className="flex h-2 gap-[3px]" aria-hidden="true">
          {parts
            .filter((p) => p.ms > 0)
            .map((p) => (
              <div
                key={p.key}
                style={{ width: `${(p.ms / sum) * 100}%` }}
                className={`rounded-[2px] ${p.cls}`}
              />
            ))}
        </div>
      )}
      <ul className="mt-3 flex flex-wrap gap-x-7 gap-y-2">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2 text-sm text-ink-2">
            <span className={`h-2.5 w-2.5 rounded-[2px] ${p.cls}`} />
            {p.label}
            <span className="figures text-ink-3">{fmtSec(timings[p.key])}</span>
          </li>
        ))}
      </ul>
    </div>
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
    "w-full rounded-md border border-rule-strong bg-bg px-4 py-3 text-ink placeholder:text-ink-3 transition-colors focus:border-brass focus:outline-none focus:ring-2 focus:ring-brass/25 disabled:opacity-60";
  const fieldLabel = "mb-2.5 flex h-6 items-baseline gap-3 text-[15px] font-medium text-ink";

  return (
    <div className="min-h-screen bg-bg pb-20 pt-28 text-ink">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        {/* Header */}
        <motion.header
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="mb-10 max-w-3xl"
        >
          <p className="eyebrow">CaseLedger · Research desk</p>
          <h1 className="display mt-4 text-[2.6rem] text-ink sm:text-6xl">Verified Legal Research</h1>
          <p className="mt-5 text-lg leading-relaxed text-ink-2">
            Citation and outcome intelligence for Indian case law, grounded in Supreme Court
            judgments, with every cited precedent independently verified.
          </p>
        </motion.header>

        {/* Form */}
        <Panel className="mb-8">
          <form onSubmit={handleSubmit}>
            <div className="border-b border-rule p-6 md:p-8">
              <p className="eyebrow mb-3">Try an example</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {EXAMPLES.map((ex) => {
                  const [statute, topic] = ex.label.split(" · ");
                  const selected = facts === ex.facts && query === ex.query;
                  return (
                    <button
                      key={ex.label}
                      type="button"
                      disabled={loading}
                      aria-pressed={selected}
                      onClick={() => {
                        setFacts(ex.facts);
                        setQuery(ex.query);
                      }}
                      className={`rounded-md border px-4 py-3 text-left transition-colors disabled:opacity-50 ${
                        selected
                          ? "border-brass bg-brass/10"
                          : "border-rule-strong hover:border-ink-3 hover:bg-raised"
                      }`}
                    >
                      <span className={`figures block text-xs ${selected ? "text-brass" : "text-ink-3"}`}>
                        {statute}
                      </span>
                      <span className="mt-1 block text-[15px] leading-snug text-ink">
                        {topic ?? statute}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-7 p-6 md:p-8">
              <div>
                <label htmlFor="facts" className={fieldLabel}>
                  <span className="figures text-xs text-brass">01</span> Case facts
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
                <label htmlFor="query" className={fieldLabel}>
                  <span className="figures text-xs text-brass">02</span> Legal question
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

              <div className="flex flex-col gap-6 lg:flex-row lg:items-end">
                <div>
                  <p className={fieldLabel}>
                    <span className="figures text-xs text-brass">03</span> Mode
                  </p>
                  <div className="inline-flex h-12 rounded-md border border-rule-strong bg-bg p-1">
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
                          aria-pressed={activeMode}
                          onClick={() => setMode(m.v)}
                          className={`inline-flex items-center gap-2 rounded-[4px] px-3 text-sm transition-colors sm:px-4 ${
                            activeMode
                              ? "bg-ink font-semibold text-bg"
                              : "text-ink-2 hover:text-ink"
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
                    <label htmlFor="yf" className={fieldLabel}>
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
                      className={`${inputCls} figures h-12 w-28`}
                    />
                  </div>
                  <div>
                    <label htmlFor="yt" className={fieldLabel}>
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
                      className={`${inputCls} figures h-12 w-28`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="group inline-flex h-12 items-center justify-center gap-2 rounded-md bg-brass px-7 text-base font-semibold text-bg transition-colors hover:bg-ink disabled:cursor-not-allowed disabled:opacity-60 lg:ml-auto"
                >
                  {loading ? "Analysing…" : "Run analysis"}
                  {loading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" />
                  )}
                </button>
              </div>
            </div>
          </form>
        </Panel>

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
            role="alert"
            className="mb-8 flex gap-4 rounded-lg border border-fabricated/50 bg-fabricated/10 p-5"
          >
            <AlertTriangle className="h-5 w-5 shrink-0 text-fabricated" />
            <div className="min-w-0">
              <p className="font-medium text-ink">The analysis could not be completed</p>
              <p className="mt-1 break-words text-sm text-ink-2">{error}</p>
              <p className="mt-2 text-sm text-ink-3">
                Check that the CaseLedger backend and engine are running and reachable at{" "}
                <code className="figures text-ink-2">{API_BASE}</code>, then try again.
              </p>
            </div>
          </motion.div>
        )}

        {/* Results */}
        {result && !loading && (
          <div ref={resultsRef} className="scroll-mt-24 space-y-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-rule-strong pt-6">
              <span
                className={`figures inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 text-[0.7rem] uppercase tracking-wider ${
                  result.mode === "baseline"
                    ? "border-rule-strong text-ink-2"
                    : "border-brass/60 text-brass"
                }`}
              >
                {result.mode === "baseline" ? <Layers className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                {result.mode === "baseline" ? "Baseline RAG (unverified)" : "CaseLedger (verified)"}
              </span>
              <span className="line-clamp-1 min-w-0 flex-1 text-sm text-ink-2">{result.query}</span>
              <button
                type="button"
                onClick={handleSaveCase}
                disabled={saved}
                className={`inline-flex items-center gap-2 rounded-md border px-4 py-2 text-sm transition-colors ${
                  saved
                    ? "border-rule text-ink-3"
                    : "border-rule-strong text-ink hover:border-ink-3 hover:bg-raised"
                }`}
              >
                {saved ? <BookmarkCheck className="h-4 w-4 text-brass" /> : <Bookmark className="h-4 w-4" />}
                {saved ? "Saved" : "Save case"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="inline-flex items-center gap-2 rounded-md border border-rule-strong px-4 py-2 text-sm text-ink transition-colors hover:border-ink-3 hover:bg-raised"
              >
                <RotateCcw className="h-4 w-4" /> New query
              </button>
            </div>

            <VerdictCard result={result} />

            <CitationLedger result={result} />

            <ReasoningSteps result={result} />

            <Panel delay={0.2}>
              <PanelHead
                icon={BookOpen}
                right={
                  <button
                    type="button"
                    onClick={copyAnswer}
                    className="inline-flex items-center gap-1.5 text-sm text-ink-2 transition-colors hover:text-ink"
                    title="Copy answer"
                  >
                    {copied ? <Check className="h-4 w-4 text-verified" /> : <Copy className="h-4 w-4" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                }
              >
                Full Legal Analysis
              </PanelHead>
              <div className="grid lg:grid-cols-12">
                <aside className="border-b border-rule p-6 md:p-8 lg:col-span-3 lg:border-b-0 lg:border-r">
                  <p className="eyebrow">Note</p>
                  <p className="mt-3 text-sm leading-relaxed text-ink-3">
                    Written by the language model from the retrieved passages. Check each
                    citation&apos;s mark in the ledger above before relying on it.
                  </p>
                </aside>
                <div className="p-6 md:p-8 lg:col-span-9">
                  <div className="max-w-[70ch]">
                    {result.answer_markdown ? (
                      <ReactMarkdown components={markdownComponents}>{result.answer_markdown}</ReactMarkdown>
                    ) : (
                      <p className="text-sm text-ink-3">No written analysis was returned.</p>
                    )}
                  </div>
                </div>
              </div>
            </Panel>

            <SourcesPanel result={result} />

            {result.timings_ms && <TimingsBar timings={result.timings_ms} />}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ResearchPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-bg">
          <Loader2 className="h-8 w-8 animate-spin text-brass" />
        </div>
      }
    >
      <ResearchInner />
    </Suspense>
  );
}
