import { createHash } from "node:crypto";
import type {
  FindingDraft,
  FindingSeverity,
  SecurityFinding,
} from "@/lib/scanner/types";

export const severityRank: Record<FindingSeverity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

export function createFinding(draft: FindingDraft): SecurityFinding {
  const fingerprint = [draft.ruleId, draft.affectedUrl, draft.evidence].join("|");
  const id = createHash("sha256").update(fingerprint).digest("hex").slice(0, 16);

  return { id, ...draft };
}

export function deduplicateFindings(findings: SecurityFinding[]): SecurityFinding[] {
  const unique = new Map<string, SecurityFinding>();

  for (const finding of findings) {
    const key = finding.id;
    const existing = unique.get(key);

    if (!existing || severityRank[finding.severity] > severityRank[existing.severity]) {
      unique.set(key, finding);
    }
  }

  return [...unique.values()].sort((left, right) => {
    const severityDifference = severityRank[right.severity] - severityRank[left.severity];
    return severityDifference || left.title.localeCompare(right.title);
  });
}
