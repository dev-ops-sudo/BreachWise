export type FindingSeverity = "critical" | "high" | "medium" | "low" | "info";

export type FindingConfidence = "high" | "medium" | "low";

export type FindingCategory =
  | "Transport"
  | "Security headers"
  | "Cookies"
  | "Cross-origin policy"
  | "Content"
  | "Information disclosure"
  | "Security operations";

export interface SecurityFinding {
  id: string;
  ruleId: string;
  title: string;
  description: string;
  severity: FindingSeverity;
  confidence: FindingConfidence;
  category: FindingCategory;
  affectedUrl: string;
  evidence: string;
  impact: string;
  remediation: string;
  validation: string;
  owaspCategory?: string;
  cwe?: string;
  references?: string[];
}

export interface ScannedPage {
  url: string;
  status: number;
  contentType: string;
}

export interface ScanSummary {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
  total: number;
}

export interface ScanReport {
  id: string;
  targetUrl: string;
  finalUrl: string;
  hostname: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  summary: ScanSummary;
  findings: SecurityFinding[];
  pages: ScannedPage[];
  checksPerformed: string[];
  limitations: string[];
}

export interface PageSnapshot {
  requestedUrl: string;
  finalUrl: string;
  status: number;
  headers: Headers;
  body: string;
  contentType: string;
}

export type FindingDraft = Omit<SecurityFinding, "id">;

export interface ScanOptions {
  maxPages?: number;
  requestTimeoutMs?: number;
  maxResponseBytes?: number;
}
