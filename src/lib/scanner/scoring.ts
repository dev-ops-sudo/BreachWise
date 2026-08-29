import type {
  FindingSeverity,
  ScanSummary,
  SecurityFinding,
} from "@/lib/scanner/types";

const deductions: Record<FindingSeverity, number> = {
  critical: 30,
  high: 18,
  medium: 9,
  low: 3,
  info: 0,
};

export function summarizeFindings(findings: SecurityFinding[]): ScanSummary {
  const summary: ScanSummary = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
    total: findings.length,
  };

  for (const finding of findings) summary[finding.severity] += 1;
  return summary;
}

export function calculatePostureScore(findings: SecurityFinding[]): number {
  const ruleDeductions = new Map<string, number>();

  for (const finding of findings) {
    const confidenceMultiplier =
      finding.confidence === "high" ? 1 : finding.confidence === "medium" ? 0.75 : 0.5;
    const deduction = deductions[finding.severity] * confidenceMultiplier;
    ruleDeductions.set(
      finding.ruleId,
      Math.max(ruleDeductions.get(finding.ruleId) ?? 0, deduction)
    );
  }

  const totalDeduction = [...ruleDeductions.values()].reduce(
    (sum, deduction) => sum + deduction,
    0
  );

  return Math.max(0, Math.round(100 - totalDeduction));
}

export function scoreGrade(score: number): "A" | "B" | "C" | "D" | "F" {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 40) return "D";
  return "F";
}
