import type { OccurrenceReport, PatrolReport } from "../src/types";
import type { RiskMatrixConfig } from "../src/types/whmpRisk";
import {
  auditWhrCompletenessAndConsistency,
  auditWorCompletenessAndConsistency
} from "../src/utils/integratedReportValidators";

export function auditWhRWithStoreSafe(
  report: OccurrenceReport,
  matrixConfig: RiskMatrixConfig | null
) {
  return auditWhrCompletenessAndConsistency(report, matrixConfig);
}

export function computeWorAuditAndTotals(report: PatrolReport) {
  return auditWorCompletenessAndConsistency(report);
}
