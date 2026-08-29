"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Check,
  Clock3,
  FileSearch,
  Globe2,
  History,
  LockKeyhole,
  Radar,
  ScanLine,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Footer from "@/components/Footer";
import Navbar from "@/components/Navbar";
import {
  listScanHistory,
  saveScanReport,
  type ScanHistoryEntry,
} from "@/lib/scanner/client-storage";
import type { ScanReport } from "@/lib/scanner/types";

const scanStages = [
  "Validating authorized target",
  "Inspecting HTTPS and certificate",
  "Reviewing browser security headers",
  "Checking cookies and CORS policy",
  "Crawling same-host pages safely",
  "Prioritizing evidence and fixes",
];

const capabilities = [
  { icon: LockKeyhole, label: "TLS & HTTPS", detail: "Certificate, protocol and transport controls" },
  { icon: FileSearch, label: "Web controls", detail: "Headers, cookies, CORS and mixed content" },
  { icon: Radar, label: "Safe crawler", detail: "GET-only, same-host and strictly rate limited" },
  { icon: Sparkles, label: "Actionable fixes", detail: "Evidence, impact and developer remediation" },
];

export default function ScannerPage() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [stage, setStage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ScanHistoryEntry[]>([]);

  useEffect(() => {
    setHistory(listScanHistory());
    const requestedUrl = new URLSearchParams(window.location.search).get("url");
    if (requestedUrl) setUrl(requestedUrl);
  }, []);

  useEffect(() => {
    if (!scanning) return;
    const timer = window.setInterval(() => {
      setStage((current) => Math.min(current + 1, scanStages.length - 1));
    }, 1_150);
    return () => window.clearInterval(timer);
  }, [scanning]);

  const canSubmit = useMemo(
    () => url.trim().length > 3 && authorized && !scanning,
    [url, authorized, scanning]
  );

  const handleScan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;

    setScanning(true);
    setStage(0);
    setError(null);

    try {
      const response = await fetch("/api/scans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), authorized: true }),
      });
      const data = (await response.json()) as ScanReport | { error?: string };

      if (!response.ok || !("id" in data)) {
        throw new Error("error" in data && data.error ? data.error : "The scan could not be completed.");
      }

      saveScanReport(data);
      router.push(`/scans/${data.id}`);
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : "The scan failed unexpectedly.");
      setScanning(false);
      setStage(0);
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen pb-20">
        <section className="relative overflow-hidden border-b border-slate-200/40 px-6 pb-16 pt-16 dark:border-cyan-500/10">
          <div className="pointer-events-none absolute left-1/2 top-0 h-80 w-80 -translate-x-1/2 rounded-full bg-brand-500/15 blur-3xl" />
          <div className="relative mx-auto max-w-6xl">
            <div className="mx-auto max-w-3xl text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50/80 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-700 dark:border-cyan-500/20 dark:bg-cyan-500/10 dark:text-cyan-300">
                <ShieldCheck className="h-4 w-4" /> BreachWise SafeScan
              </div>
              <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-900 md:text-6xl dark:text-white">
                See your website through a{" "}
                <span className="gradient-text">security lens</span>
              </h1>
              <p className="mx-auto mt-5 max-w-2xl text-base leading-8 text-slate-600 md:text-lg dark:text-slate-300">
                Run a non-destructive assessment of browser-facing security controls, understand the evidence, and get a prioritized path to safer configuration.
              </p>
            </div>

            <div className="mx-auto mt-10 max-w-4xl overflow-hidden rounded-3xl border border-white/60 bg-white/75 shadow-2xl shadow-brand-600/10 backdrop-blur-2xl dark:border-cyan-500/15 dark:bg-slate-950/65 dark:shadow-cyan-500/10">
              <div className="border-b border-slate-200/70 px-6 py-5 dark:border-white/10">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white shadow-lg shadow-brand-600/25">
                    <ScanLine className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-bold text-slate-900 dark:text-white">Start a passive website scan</h2>
                    <p className="text-sm text-slate-500">Usually completes within 15–45 seconds.</p>
                  </div>
                </div>
              </div>

              <form onSubmit={handleScan} className="p-6 md:p-8">
                <label htmlFor="scan-url" className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Website address
                </label>
                <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                  <div className="relative min-w-0 flex-1">
                    <Globe2 className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                    <input
                      id="scan-url"
                      type="text"
                      inputMode="url"
                      value={url}
                      onChange={(event) => setUrl(event.target.value)}
                      placeholder="https://your-website.com"
                      className="input-field h-13 !pl-12"
                      disabled={scanning}
                      autoComplete="url"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="btn-primary h-13 min-w-40 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {scanning ? <Activity className="h-4 w-4 animate-pulse" /> : <Radar className="h-4 w-4" />}
                    {scanning ? "Scanning..." : "Scan website"}
                  </button>
                </div>

                <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-white/10 dark:bg-white/[0.03]">
                  <input
                    type="checkbox"
                    checked={authorized}
                    onChange={(event) => setAuthorized(event.target.checked)}
                    disabled={scanning}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-blue-600"
                  />
                  <span className="text-sm leading-6 text-slate-600 dark:text-slate-300">
                    I own this website or have explicit permission to assess it. The scan uses safe GET requests and does not submit forms or send exploit payloads.
                  </span>
                </label>

                {error ? (
                  <div role="alert" className="mt-5 rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
                    {error}
                  </div>
                ) : null}

                {scanning ? (
                  <div aria-live="polite" className="mt-6 rounded-2xl border border-brand-200 bg-brand-50/70 p-5 dark:border-cyan-500/20 dark:bg-cyan-500/[0.07]">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-bold text-brand-700 dark:text-cyan-300">
                          {scanStages[stage]}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">Do not close this tab while the assessment is running.</p>
                      </div>
                      <span className="font-mono text-xs text-brand-600">{stage + 1}/{scanStages.length}</span>
                    </div>
                    <div className="mt-4 h-2 overflow-hidden rounded-full bg-brand-100 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-brand-600 to-cyan-400 transition-all duration-700"
                        style={{ width: `${((stage + 1) / scanStages.length) * 100}%` }}
                      />
                    </div>
                  </div>
                ) : null}
              </form>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-16">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {capabilities.map(({ icon: Icon, label, detail }) => (
              <div key={label} className="glass-card rounded-2xl p-5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-100 text-brand-700">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-bold text-slate-900 dark:text-white">{label}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-500">{detail}</p>
              </div>
            ))}
          </div>
        </section>

        {history.length ? (
          <section className="mx-auto max-w-6xl px-6 pb-16">
            <div className="mb-6 flex items-end justify-between gap-4">
              <div>
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-brand-600">
                  <History className="h-4 w-4" /> Browser history
                </p>
                <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">Recent assessments</h2>
              </div>
              <p className="hidden text-sm text-slate-500 sm:block">Stored only in this browser for the MVP.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {history.slice(0, 6).map((item) => (
                <Link
                  key={item.id}
                  href={`/scans/${item.id}`}
                  className="glass-card group rounded-2xl p-5 hover:-translate-y-1"
                >
                  <div className="flex items-start justify-between gap-4">
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-slate-900 dark:text-white">{item.hostname}</span>
                      <span className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                        <Clock3 className="h-3.5 w-3.5" /> {new Date(item.completedAt).toLocaleString()}
                      </span>
                    </span>
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-lg font-black text-brand-700">
                      {item.score}
                    </span>
                  </div>
                  <div className="mt-5 flex items-center justify-between text-sm">
                    <span className="text-slate-500">{item.totalFindings} findings</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-brand-600">
                      Open <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mx-auto max-w-4xl px-6">
          <div className="rounded-3xl border border-emerald-500/20 bg-emerald-500/[0.07] p-7 md:p-9">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                <Check className="h-6 w-6" />
              </span>
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">What this assessment does—and does not do</h2>
                <p className="mt-3 text-sm leading-7 text-slate-600 dark:text-slate-300">
                  SafeScan reviews externally observable controls and configuration. It does not claim to prove a site is secure, access private accounts, brute-force credentials, or exploit vulnerabilities. Use it as an evidence-backed starting point for remediation.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
