"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Filter,
  Globe2,
  Info,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import Footer from "@/components/Footer";
import Navbar from "@/components/Navbar";
import FindingCard from "@/components/scanner/FindingCard";
import { loadScanReport } from "@/lib/scanner/client-storage";
import type {
  FindingSeverity,
  ScanReport,
  SecurityFinding,
} from "@/lib/scanner/types";

const severityCards: Array<{
  key: Exclude<FindingSeverity, "info">;
  label: string;
  color: string;
  icon: typeof AlertTriangle;
}> = [
  { key: "critical", label: "Critical", color: "text-fuchsia-600 bg-fuchsia-500/10 border-fuchsia-500/20", icon: ShieldAlert },
  { key: "high", label: "High", color: "text-red-600 bg-red-500/10 border-red-500/20", icon: ShieldAlert },
  { key: "medium", label: "Medium", color: "text-amber-600 bg-amber-500/10 border-amber-500/20", icon: AlertTriangle },
  { key: "low", label: "Low", color: "text-blue-600 bg-blue-500/10 border-blue-500/20", icon: Info },
];

function safeFilename(hostname: string): string {
  return hostname.replace(/[^a-z0-9.-]/gi, "_");
}

function asciiText(value: string): string {
  return value
    .replace(/[–—]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, "");
}

export default function ScanReportPage() {
  const params = useParams<{ id: string }>();
  const [report, setReport] = useState<ScanReport | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [severity, setSeverity] = useState<"all" | FindingSeverity>("all");
  const [query, setQuery] = useState("");
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setReport(loadScanReport(params.id));
    setLoaded(true);
  }, [params.id]);

  const visibleFindings = useMemo(() => {
    if (!report) return [];
    const normalizedQuery = query.trim().toLowerCase();

    return report.findings.filter((finding) => {
      const matchesSeverity = severity === "all" || finding.severity === severity;
      const matchesQuery =
        !normalizedQuery ||
        [finding.title, finding.ruleId, finding.category, finding.affectedUrl]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery);
      return matchesSeverity && matchesQuery;
    });
  }, [report, query, severity]);

  const downloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = `${safeFilename(report.hostname)}-breachwise-report.json`;
    anchor.click();
    URL.revokeObjectURL(href);
  };

  const downloadPdf = async () => {
    if (!report) return;
    setDownloading(true);

    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 48;
      const textWidth = pageWidth - margin * 2;
      let y = 54;

      const newPageIfNeeded = (requiredHeight: number) => {
        if (y + requiredHeight > pageHeight - 48) {
          doc.addPage();
          y = 54;
        }
      };

      const paragraph = (text: string, size = 10, lineHeight = 14, color: [number, number, number] = [51, 65, 85]) => {
        doc.setFontSize(size);
        doc.setTextColor(...color);
        const lines = doc.splitTextToSize(asciiText(text), textWidth) as string[];
        newPageIfNeeded(lines.length * lineHeight + 4);
        doc.text(lines, margin, y);
        y += lines.length * lineHeight + 4;
      };

      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, pageWidth, 132, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(24);
      doc.text("BreachWise Security Assessment", margin, 55);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(11);
      doc.text(asciiText(report.hostname), margin, 78);
      doc.text(`Posture score ${report.score}/100 | Grade ${report.grade}`, margin, 99);
      doc.text(new Date(report.completedAt).toLocaleString(), margin, 116);
      y = 165;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.setTextColor(15, 23, 42);
      doc.text("Executive summary", margin, y);
      y += 22;
      doc.setFont("helvetica", "normal");
      paragraph(
        `${report.summary.total} potential findings were observed across ${report.pages.length} page(s): ` +
          `${report.summary.critical} critical, ${report.summary.high} high, ${report.summary.medium} medium, ` +
          `${report.summary.low} low and ${report.summary.info} informational.`
      );
      paragraph(
        "This report records a non-destructive, unauthenticated passive assessment. Findings require developer review and do not guarantee exploitability or complete coverage."
      );
      y += 10;

      report.findings.forEach((finding: SecurityFinding, index: number) => {
        newPageIfNeeded(120);
        doc.setDrawColor(203, 213, 225);
        doc.line(margin, y, pageWidth - margin, y);
        y += 20;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(12);
        doc.setTextColor(15, 23, 42);
        const title = `${index + 1}. [${finding.severity.toUpperCase()}] ${asciiText(finding.title)}`;
        const titleLines = doc.splitTextToSize(title, textWidth) as string[];
        doc.text(titleLines, margin, y);
        y += titleLines.length * 15 + 4;
        doc.setFont("helvetica", "normal");
        paragraph(`Rule: ${finding.ruleId} | Confidence: ${finding.confidence} | ${finding.category}`, 9, 12, [100, 116, 139]);
        paragraph(`Evidence: ${finding.evidence}`);
        paragraph(`Potential impact: ${finding.impact}`);
        paragraph(`Recommended fix: ${finding.remediation}`);
        paragraph(`Validation: ${finding.validation}`);
        y += 8;
      });

      newPageIfNeeded(100);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text("Assessment limitations", margin, y);
      y += 22;
      doc.setFont("helvetica", "normal");
      report.limitations.forEach((limitation) => paragraph(`- ${limitation}`));

      doc.save(`${safeFilename(report.hostname)}-breachwise-report.pdf`);
    } finally {
      setDownloading(false);
    }
  };

  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-500">
        Loading assessment...
      </div>
    );
  }

  if (!report) {
    return (
      <>
        <Navbar />
        <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-6 text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-white/5">
            <FileSearchIcon />
          </span>
          <h1 className="mt-6 text-2xl font-bold text-slate-900 dark:text-white">Assessment not found</h1>
          <p className="mt-3 leading-7 text-slate-500">
            MVP reports are stored in the browser that ran the scan. The report may have been cleared or opened on another device.
          </p>
          <Link href="/scanner" className="btn-primary mt-7">
            Start a new scan
          </Link>
        </main>
        <Footer />
      </>
    );
  }

  const riskCount = report.summary.critical + report.summary.high;

  return (
    <>
      <Navbar />
      <main className="min-h-screen pb-20">
        <section className="border-b border-slate-200/50 bg-slate-950 px-6 py-10 text-white dark:border-cyan-500/10">
          <div className="mx-auto max-w-6xl">
            <Link href="/scanner" className="inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-cyan-300">
              <ArrowLeft className="h-4 w-4" /> Back to scanner
            </Link>
            <div className="mt-6 flex flex-col justify-between gap-7 lg:flex-row lg:items-end">
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-cyan-400">Security posture report</p>
                <h1 className="mt-3 truncate text-3xl font-extrabold md:text-5xl">{report.hostname}</h1>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-400">
                  <span className="inline-flex items-center gap-2"><Globe2 className="h-4 w-4" /> {report.pages.length} pages observed</span>
                  <span className="inline-flex items-center gap-2"><Clock3 className="h-4 w-4" /> {(report.durationMs / 1_000).toFixed(1)} seconds</span>
                  <a href={report.finalUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-cyan-300">
                    Open target <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={downloadJson} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold transition hover:bg-white/10">
                  <FileJson className="h-4 w-4" /> JSON
                </button>
                <button type="button" onClick={downloadPdf} disabled={downloading} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold transition hover:bg-white/10 disabled:opacity-50">
                  <Download className="h-4 w-4" /> {downloading ? "Preparing..." : "PDF report"}
                </button>
                <Link href={`/scanner?url=${encodeURIComponent(report.targetUrl)}`} className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-cyan-300">
                  <RefreshCw className="h-4 w-4" /> Re-scan
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto -mt-1 max-w-6xl px-6 py-10">
          <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
            <div className="glass-card flex min-h-64 flex-col items-center justify-center rounded-3xl p-7 text-center">
              <div
                className="relative flex h-40 w-40 items-center justify-center rounded-full"
                style={{ background: `conic-gradient(#2563eb ${report.score * 3.6}deg, rgba(148,163,184,0.2) 0deg)` }}
              >
                <div className="flex h-32 w-32 flex-col items-center justify-center rounded-full bg-white dark:bg-slate-950">
                  <span className="text-5xl font-black text-slate-900 dark:text-white">{report.score}</span>
                  <span className="text-xs font-bold uppercase tracking-[0.18em] text-slate-400">out of 100</span>
                </div>
              </div>
              <p className="mt-5 text-lg font-bold text-slate-900 dark:text-white">Grade {report.grade}</p>
              <p className="mt-1 text-sm text-slate-500">Transparent configuration posture score</p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {severityCards.map(({ key, label, color, icon: Icon }) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => setSeverity((current) => (current === key ? "all" : key))}
                  className={`rounded-2xl border p-5 text-left transition hover:-translate-y-0.5 ${color} ${severity === key ? "ring-2 ring-current ring-offset-2 dark:ring-offset-slate-950" : ""}`}
                >
                  <div className="flex items-center justify-between">
                    <Icon className="h-5 w-5" />
                    <span className="text-3xl font-black">{report.summary[key]}</span>
                  </div>
                  <p className="mt-7 text-xs font-bold uppercase tracking-[0.18em]">{label}</p>
                </button>
              ))}
            </div>
          </div>

          <div className={`mt-6 rounded-2xl border p-5 ${riskCount ? "border-red-500/20 bg-red-500/[0.06]" : "border-emerald-500/20 bg-emerald-500/[0.07]"}`}>
            <div className="flex items-start gap-3">
              {riskCount ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" /> : <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />}
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {riskCount ? `${riskCount} high-priority finding${riskCount === 1 ? "" : "s"} need review` : "No high-priority browser-facing findings were observed"}
                </p>
                <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  Findings represent observed configuration signals, not proof of exploitation. Review the evidence, apply fixes in a test environment and re-scan.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6">
          <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 dark:border-white/10 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-600">Evidence and remediation</p>
              <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">Potential findings</h2>
              <p className="mt-1 text-sm text-slate-500">Showing {visibleFindings.length} of {report.findings.length}</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input aria-label="Search findings" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search findings" className="input-field !py-2.5 !pl-9 sm:w-56" />
              </div>
              <div className="relative">
                <Filter className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <select aria-label="Filter findings by severity" value={severity} onChange={(event) => setSeverity(event.target.value as "all" | FindingSeverity)} className="input-field appearance-none !py-2.5 !pl-9 sm:w-40">
                  <option value="all">All severities</option>
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                  <option value="info">Info</option>
                </select>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            {visibleFindings.map((finding) => <FindingCard key={finding.id} finding={finding} />)}
            {!visibleFindings.length ? (
              <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500 dark:border-white/15">
                No findings match the current filters.
              </div>
            ) : null}
          </div>
        </section>

        <section className="mx-auto mt-14 grid max-w-6xl gap-6 px-6 lg:grid-cols-2">
          <div className="glass-card rounded-3xl p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600"><ShieldCheck className="h-5 w-5" /></span>
              <h2 className="font-bold text-slate-900 dark:text-white">Checks performed</h2>
            </div>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {report.checksPerformed.map((check) => (
                <li key={check} className="flex items-start gap-2 text-sm text-slate-600 dark:text-slate-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> {check}
                </li>
              ))}
            </ul>
          </div>
          <div className="glass-card rounded-3xl p-6">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600"><Info className="h-5 w-5" /></span>
              <h2 className="font-bold text-slate-900 dark:text-white">Coverage limitations</h2>
            </div>
            <ul className="mt-5 space-y-3">
              {report.limitations.map((limitation) => (
                <li key={limitation} className="flex items-start gap-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" /> {limitation}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

function FileSearchIcon() {
  return <FileText className="h-7 w-7" />;
}
