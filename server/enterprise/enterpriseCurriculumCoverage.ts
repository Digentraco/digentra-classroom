import type {
  CurriculumCoverageReport,
  EnterpriseSnapshot
} from "../../src/features/enterprise/types";
import { roundRate } from "./enterpriseProgressAnalytics";

export function buildCurriculumCoverageReport(
  snapshot: EnterpriseSnapshot
): CurriculumCoverageReport {
  const coveredStandardIds = new Set(
    snapshot.assignments.flatMap((assignment) => assignment.standardIds ?? [])
  );
  const standardScoreRates = new Map<string, number[]>();

  snapshot.studentSubmissions.forEach((submission) => {
    (submission.rubricScores ?? []).forEach((score) => {
      score.standardIds.forEach((standardId) => {
        const rates = standardScoreRates.get(standardId) ?? [];
        rates.push(score.maxScore ? score.score / score.maxScore : 0);
        standardScoreRates.set(standardId, rates);
      });
    });
  });

  const assessedStandardIds = new Set(standardScoreRates.keys());
  const gapStandards = snapshot.curriculumStandards.filter(
    (standard) => !coveredStandardIds.has(standard.id)
  );
  const needsEvidenceStandards = snapshot.curriculumStandards.filter(
    (standard) => coveredStandardIds.has(standard.id) && !assessedStandardIds.has(standard.id)
  );
  const scoredRates = Array.from(standardScoreRates.values()).flat();
  const masteryRate = scoredRates.length
    ? roundRate(scoredRates.reduce((sum, rate) => sum + rate, 0) / scoredRates.length)
    : 0;
  const subjectSummaries = Array.from(
    new Set(snapshot.curriculumStandards.map((standard) => standard.subject))
  ).map((subject) => {
    const standards = snapshot.curriculumStandards.filter((standard) => standard.subject === subject);
    const coveredCount = standards.filter((standard) => coveredStandardIds.has(standard.id)).length;
    const assessedCount = standards.filter((standard) => assessedStandardIds.has(standard.id)).length;
    const subjectRates = standards.flatMap((standard) => standardScoreRates.get(standard.id) ?? []);

    return {
      subject,
      standards: standards.length,
      coveredStandards: coveredCount,
      assessedStandards: assessedCount,
      coverageRate: standards.length ? roundRate(coveredCount / standards.length) : 0,
      masteryRate: subjectRates.length
        ? roundRate(subjectRates.reduce((sum, rate) => sum + rate, 0) / subjectRates.length)
        : 0,
      gapCount: standards.length - coveredCount
    };
  });

  return {
    tenantId: snapshot.tenant.id,
    generatedAt: new Date().toISOString(),
    standards: snapshot.curriculumStandards.length,
    coveredStandards: coveredStandardIds.size,
    assessedStandards: assessedStandardIds.size,
    coverageRate: snapshot.curriculumStandards.length
      ? roundRate(coveredStandardIds.size / snapshot.curriculumStandards.length)
      : 0,
    masteryRate,
    gapStandards,
    needsEvidenceStandards,
    subjectSummaries
  };
}
