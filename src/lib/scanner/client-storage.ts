import type { ScanReport } from "@/lib/scanner/types";

const REPORT_PREFIX = "breachwise.scan.report.";
const HISTORY_KEY = "breachwise.scan.history";
const MAX_HISTORY = 10;

export interface ScanHistoryEntry {
  id: string;
  targetUrl: string;
  hostname: string;
  score: number;
  grade: ScanReport["grade"];
  completedAt: string;
  totalFindings: number;
  highRiskFindings: number;
}

function reportKey(id: string): string {
  return `${REPORT_PREFIX}${id}`;
}

export function saveScanReport(report: ScanReport): void {
  if (typeof window === "undefined") return;

  window.localStorage.setItem(reportKey(report.id), JSON.stringify(report));
  const existing = listScanHistory().filter((item) => item.id !== report.id);
  const entry: ScanHistoryEntry = {
    id: report.id,
    targetUrl: report.targetUrl,
    hostname: report.hostname,
    score: report.score,
    grade: report.grade,
    completedAt: report.completedAt,
    totalFindings: report.summary.total,
    highRiskFindings: report.summary.critical + report.summary.high,
  };

  const next = [entry, ...existing].slice(0, MAX_HISTORY);
  window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));

  for (const removed of existing.slice(MAX_HISTORY - 1)) {
    window.localStorage.removeItem(reportKey(removed.id));
  }
}

export function loadScanReport(id: string): ScanReport | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(reportKey(id));
    return raw ? (JSON.parse(raw) as ScanReport) : null;
  } catch {
    return null;
  }
}

export function listScanHistory(): ScanHistoryEntry[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    const parsed = raw ? (JSON.parse(raw) as ScanHistoryEntry[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
