"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDown, ArrowRight } from "lucide-react";
import Stamp, { STATUS_META } from "@/components/Stamp";
import { API_BASE, type CitationStatus } from "@/utils/api";

/* ------------------------------------------------------------------ */
/* Content                                                             */
/* ------------------------------------------------------------------ */

// Real entries produced by the verifier during our evaluation runs.
const LEDGER_SAMPLE: {
  caseName: string;
  citation: string;
  status: CitationStatus;
  note: string;
}[] = [
  {
    caseName: "Dashrath Rupsingh Rathod vs State of Maharashtra",
    citation: "2014 (9) SCC 129",
    status: "VERIFIED",
    note: "Judgment found. Its text supports the claim.",
  },
  {
    caseName: "Padman Bibhar vs State of Odisha",
    citation: "(2018) 6 SCC 610",
    status: "UNVERIFIED",
    note: "A real case, but its full text is not in the knowledge base to check.",
  },
  {
    caseName: "K. Venkatakrishnan v. State of Karnataka",
    citation: "(2008) 10 SCC 361",
    status: "FABRICATED",
    note: "Found nowhere in the knowledge base or among the cases it cites.",
  },
];

const STEPS = [
  {
    title: "Hybrid retrieval",
    body: "Finds the most relevant passages in the Supreme Court judgments by searching on meaning and on exact keywords together, then re-ranks what it found.",
    detail: "dense + BM25 → fusion → re-rank",
  },
  {
    title: "Multi-hop reasoning",
    body: "Works through the problem in steps: the legal issues, the law that applies, the precedents, then a conclusion. Precedents may only come from the passages it retrieved.",
    detail: "issues → law → precedents",
  },
  {
    title: "Outcome prediction",
    body: "Predicts whether relief is likely to be granted. The confidence score combines the model's own estimate with how often repeated runs reach the same verdict, then drops when the cited cases fail verification.",
    detail: "self-consistency sampling",
  },
  {
    title: "Citation verification",
    body: "A separate verifier looks up every case the answer cited and reads the judgment to see whether it really supports the claim.",
    detail: "verified · unverified · fabricated",
  },
];

const LABELS: { status: CitationStatus; body: string }[] = [
  {
    status: "VERIFIED",
    body: "The judgment is in the knowledge base and its text supports what was claimed.",
  },
  {
    status: "UNVERIFIED",
    body: "The case is real, but the claim could not be confirmed: the full text is missing, the passages do not support it, or the citation number does not match.",
  },
  {
    status: "FABRICATED",
    body: "The case appears nowhere in the knowledge base or among the cases it cites. Treat it as invented until you have checked it yourself.",
  },
];

// Results of data/eval/hallucination.json: 5 scenarios, both systems checked by the same verifier.
const EVALUATION = [
  {
    name: "Baseline RAG",
    note: "Retrieve passages, answer in one pass",
    counts: { VERIFIED: 0, UNVERIFIED: 8, FABRICATED: 1 },
  },
  {
    name: "CaseLedger",
    note: "Step-by-step reasoning over retrieved passages",
    counts: { VERIFIED: 5, UNVERIFIED: 6, FABRICATED: 0 },
  },
] as const;

const STATUS_ORDER: CitationStatus[] = ["VERIFIED", "UNVERIFIED", "FABRICATED"];

/* ------------------------------------------------------------------ */
/* Building blocks                                                     */
/* ------------------------------------------------------------------ */

const EASE = [0.22, 1, 0.36, 1] as const;

function Reveal({
  children,
  delay = 0,
  className = "",
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5, delay, ease: EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

function SectionHead({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <Reveal className="mb-12 max-w-3xl">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="display mt-4 text-4xl text-ink sm:text-5xl">{title}</h2>
    </Reveal>
  );
}

function EvaluationBar({ run }: { run: (typeof EVALUATION)[number] }) {
  const total = STATUS_ORDER.reduce((n, s) => n + run.counts[s], 0);
  return (
    <div className="grid gap-4 border-t border-rule py-7 md:grid-cols-12 md:items-center md:gap-8">
      <div className="md:col-span-3">
        <p className="font-serif text-2xl text-ink">{run.name}</p>
        <p className="mt-1 text-sm text-ink-3">{run.note}</p>
      </div>
      <div className="md:col-span-7">
        <div
          className="flex h-10 gap-[3px]"
          role="img"
          aria-label={`${run.name}: ${run.counts.VERIFIED} verified, ${run.counts.UNVERIFIED} unverified, ${run.counts.FABRICATED} fabricated of ${total} citations`}
        >
          {STATUS_ORDER.filter((s) => run.counts[s] > 0).map((s) => (
            <div
              key={s}
              style={{ width: `${(run.counts[s] / total) * 100}%` }}
              className={`figures flex items-center rounded-[3px] px-3 text-sm font-medium text-bg ${STATUS_META[s].bg}`}
            >
              {run.counts[s]}
            </div>
          ))}
        </div>
      </div>
      <p className="md:col-span-2 md:text-right">
        <span className="font-serif text-4xl leading-none text-ink">{run.counts.VERIFIED}</span>
        <span className="figures ml-2 text-sm text-ink-3">of {total} verified</span>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function Home() {
  // The judgment count is a fixed display figure; the other figures come from the running pipeline.
  const [stats, setStats] = useState({
    judgments: 1300,
    chunks: 28832,
    years: [1950, 2026] as [number, number],
    model: "qwen2.5:7b-instruct",
  });

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE}/api/research/stats`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d || typeof d.judgments !== "number") return;
        setStats((prev) => ({
          judgments: prev.judgments,
          chunks: typeof d.chunks === "number" ? d.chunks : prev.chunks,
          years: Array.isArray(d.year_range) && d.year_range.length === 2 ? d.year_range : prev.years,
          model: typeof d.llm_model === "string" ? d.llm_model : prev.model,
        }));
      })
      .catch(() => {
        /* backend offline: keep the built-in figures */
      });
    return () => controller.abort();
  }, []);

  const figures = [
    { value: stats.judgments.toLocaleString("en-IN"), label: "Supreme Court judgments" },
    { value: stats.chunks.toLocaleString("en-IN"), label: "indexed passages" },
    { value: `${stats.years[0]}–${stats.years[1]}`, label: "years covered" },
    { value: "Local", label: `runs on this machine · ${stats.model}` },
  ];

  return (
    <div className="bg-bg">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="ruled-page pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto max-w-6xl px-5 pb-20 pt-36 sm:px-8 lg:pt-44">
          <div className="grid items-center gap-14 lg:grid-cols-12 lg:gap-10">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: EASE }}
              className="lg:col-span-7"
            >
              <p className="eyebrow">Verified citation and outcome intelligence · Indian case law</p>
              <h1 className="display mt-6 text-[2.75rem] text-ink sm:text-6xl lg:text-[4.6rem]">
                Every citation,{" "}
                <em className="text-brass">checked against the judgment itself.</em>
              </h1>
              <p className="mt-7 max-w-xl text-lg leading-relaxed text-ink-2">
                Language models invent case law that looks real. CaseLedger answers your question
                from Supreme Court of India judgments, predicts the likely outcome, then verifies
                every case it cited and shows you which ones hold up.
              </p>
              <div className="mt-10 flex flex-wrap items-center gap-x-7 gap-y-4">
                <Link
                  href="/research"
                  className="group inline-flex items-center gap-2 rounded-md bg-brass px-6 py-3.5 text-base font-semibold text-bg transition-colors hover:bg-ink"
                >
                  Start research
                  <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <a
                  href="#features"
                  className="inline-flex items-center gap-2 text-base text-ink-2 underline decoration-rule-strong underline-offset-[6px] transition-colors hover:text-ink hover:decoration-ink"
                >
                  See how it works
                  <ArrowDown className="h-4 w-4" />
                </a>
              </div>
            </motion.div>

            {/* The signature: a real citation ledger */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.15, ease: EASE }}
              className="lg:col-span-5"
            >
              <div className="rounded-lg border border-rule-strong bg-surface shadow-2xl shadow-black/40">
                <div className="flex items-center justify-between border-b border-rule px-5 py-3.5">
                  <p className="eyebrow text-ink-2">Citation ledger</p>
                  <p className="eyebrow">3 entries</p>
                </div>
                <ol>
                  {LEDGER_SAMPLE.map((entry, i) => (
                    <li key={entry.caseName} className="flex border-b border-rule last:border-b-0">
                      <span className="figures w-12 shrink-0 border-r border-brass/35 py-5 text-center text-xs text-ink-3">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <div className="min-w-0 flex-1 px-5 py-5">
                        <p className="font-serif text-[1.15rem] leading-snug text-ink">
                          {entry.caseName}
                        </p>
                        <p className="figures mt-1 text-xs text-ink-3">{entry.citation}</p>
                        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
                          <Stamp status={entry.status} />
                          <p className="min-w-[12rem] flex-1 text-sm leading-snug text-ink-2">
                            {entry.note}
                          </p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
              <p className="figures mt-3 text-xs text-ink-3">
                Real entries from our evaluation runs.
              </p>
            </motion.div>
          </div>

          {/* Corpus figures */}
          <motion.dl
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.3 }}
            className="mt-20 grid grid-cols-2 border-t border-rule-strong lg:grid-cols-4"
          >
            {figures.map((f, i) => (
              <div
                key={f.label}
                className={`border-rule py-6 pr-6 ${i > 0 ? "lg:border-l lg:pl-6" : ""} ${
                  i % 2 === 1 ? "border-l pl-6" : ""
                } ${i > 1 ? "border-t lg:border-t-0" : ""}`}
              >
                <dd className="whitespace-nowrap font-serif text-3xl leading-none text-ink sm:text-4xl">{f.value}</dd>
                <dt className="mt-2.5 text-sm text-ink-3">{f.label}</dt>
              </div>
            ))}
          </motion.dl>
        </div>
      </section>

      {/* How it works */}
      <section id="features" className="border-t border-rule">
        <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
          <SectionHead eyebrow="How it works" title="Four steps from a question to a checked answer." />
          <ol>
            {STEPS.map((step, i) => (
              <Reveal key={step.title} delay={i * 0.05}>
                <li className="grid gap-x-8 gap-y-3 border-t border-rule py-8 md:grid-cols-12 md:items-baseline">
                  <span className="figures text-sm text-brass md:col-span-1">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <h3 className="font-serif text-[1.7rem] leading-tight text-ink md:col-span-3">
                    {step.title}
                  </h3>
                  <p className="leading-relaxed text-ink-2 md:col-span-5">{step.body}</p>
                  <p className="figures text-xs text-ink-3 md:col-span-3 md:text-right">
                    {step.detail}
                  </p>
                </li>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      {/* The three labels */}
      <section className="border-t border-rule bg-surface">
        <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
          <SectionHead eyebrow="Reading the ledger" title="Three marks. No citation goes unlabelled." />
          <div className="grid gap-px overflow-hidden rounded-lg border border-rule bg-rule md:grid-cols-3">
            {LABELS.map((l, i) => (
              <Reveal key={l.status} delay={i * 0.05} className="bg-surface p-7">
                <Stamp status={l.status} />
                <p className="mt-6 leading-relaxed text-ink-2">{l.body}</p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Evaluation */}
      <section className="border-t border-rule">
        <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
          <SectionHead eyebrow="Evaluation" title="The same questions, with and without CaseLedger." />
          <Reveal>
            <div className="border-b border-rule">
              {EVALUATION.map((run) => (
                <EvaluationBar key={run.name} run={run} />
              ))}
            </div>
            <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <ul className="flex flex-wrap gap-x-6 gap-y-2">
                {STATUS_ORDER.map((s) => (
                  <li key={s} className="flex items-center gap-2 text-sm text-ink-2">
                    <span className={`h-2.5 w-2.5 rounded-[2px] ${STATUS_META[s].bg}`} />
                    {STATUS_META[s].label}
                  </li>
                ))}
              </ul>
              <p className="max-w-md text-sm leading-relaxed text-ink-3 md:text-right">
                Citations produced across 5 test scenarios, both checked by the same verifier. A
                small sample: it shows a direction, not a proven result.
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Call to action */}
      <section className="border-t border-rule">
        <div className="mx-auto max-w-6xl px-5 py-24 sm:px-8">
          <Reveal className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
            <div>
              <h2 className="display text-4xl text-ink sm:text-6xl">
                Ask a question. <em className="text-brass">See what holds up.</em>
              </h2>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-2">
                Everything runs on this machine. Your case facts are never sent to a cloud service.
              </p>
            </div>
            <Link
              href="/research"
              className="group inline-flex shrink-0 items-center gap-2 self-start rounded-md bg-brass px-6 py-3.5 text-base font-semibold text-bg transition-colors hover:bg-ink md:self-auto"
            >
              Start research
              <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
