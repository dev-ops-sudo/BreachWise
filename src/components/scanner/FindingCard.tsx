"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  CircleAlert,
  Copy,
  ExternalLink,
  Info,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import type { FindingSeverity, SecurityFinding } from "@/lib/scanner/types";

const severityStyles: Record<
  FindingSeverity,
  { badge: string; border: string; icon: typeof AlertTriangle }
> = {
  critical: {
    badge: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-200",
    border: "border-red-300 dark:border-red-900",
    icon: ShieldAlert,
  },
  high: {
    badge: "bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-200",
    border: "border-orange-300 dark:border-orange-900",
    icon: AlertTriangle,
  },
  medium: {
    badge: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200",
    border: "border-amber-300 dark:border-amber-900",
    icon: CircleAlert,
  },
  low: {
    badge: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200",
    border: "border-blue-300 dark:border-blue-900",
    icon: Info,
  },
  info: {
    badge: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
    border: "border-slate-300 dark:border-slate-700",
    icon: Info,
  },
};

export default function FindingCard({ finding }: { finding: SecurityFinding }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const style = severityStyles[finding.severity];
  const SeverityIcon = style.icon;

  const copyFix = async () => {
    try {
      await navigator.clipboard.writeText(finding.remediation);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className={`overflow-hidden rounded-2xl border bg-white shadow-sm dark:bg-slate-900 ${style.border}`}>
      <button
        type="button"
        className="flex w-full items-start gap-3 p-5 text-left transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:hover:bg-slate-800/70"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
      >
        <span className={`mt-0.5 rounded-lg p-2 ${style.badge}`} aria-hidden="true">
          <SeverityIcon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wide ${style.badge}`}>
              {finding.severity}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {finding.ruleId} · {finding.category}
            </span>
          </span>
          <span className="mt-2 block text-base font-semibold text-slate-950 dark:text-white">
            {finding.title}
          </span>
          <span className="mt-1 block break-all text-xs text-slate-500 dark:text-slate-400">
            {finding.affectedUrl}
          </span>
        </span>
        <ChevronDown
          className={`mt-1 h-5 w-5 shrink-0 text-slate-400 transition-transform ${expanded ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {expanded && (
        <div className="space-y-5 border-t border-slate-200 px-5 pb-5 pt-4 dark:border-slate-800">
          <p className="text-sm leading-6 text-slate-700 dark:text-slate-300">{finding.description}</p>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/70">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Evidence</p>
              <p className="mt-2 break-words text-sm text-slate-800 dark:text-slate-200">{finding.evidence}</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/70">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Why it matters</p>
              <p className="mt-2 text-sm leading-6 text-slate-800 dark:text-slate-200">{finding.impact}</p>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/70 dark:bg-emerald-950/30">
            <div className="flex items-start gap-3">
              <Wrench className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">Recommended fix</p>
                <p className="mt-2 text-sm leading-6 text-emerald-950 dark:text-emerald-100">{finding.remediation}</p>
                <button
                  type="button"
                  onClick={copyFix}
                  className="mt-3 inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-500 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {copied ? "Copied" : "Copy fix"}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Confidence: <strong className="text-slate-700 dark:text-slate-200">{finding.confidence}</strong></span>
            {finding.owaspCategory && <span>OWASP: {finding.owaspCategory}</span>}
            {finding.cwe && <span>{finding.cwe}</span>}
            {finding.references?.map((reference) => (
              <a
                key={reference}
                href={reference}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-300"
              >
                Reference <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ))}
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 dark:border-indigo-900/70 dark:bg-indigo-950/30">
            <p className="text-xs font-bold uppercase tracking-wide text-indigo-800 dark:text-indigo-300">Validate the change</p>
            <p className="mt-2 text-sm leading-6 text-indigo-950 dark:text-indigo-100">{finding.validation}</p>
          </div>
        </div>
      )}
    </article>
  );
}
