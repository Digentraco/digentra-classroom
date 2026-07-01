import {
  type EnterpriseRouteRegistrar,
  type EnterpriseRouteRequest,
  type EnterpriseRouteResponder,
  queryParam,
  routeParam,
  sendRouteError,
  sendValidationError
} from "./enterpriseRouteUtils";
import { runIdempotentEnterpriseMutation } from "./enterpriseRouteIdempotency";
import {
  createLaunchApprovalWorkOrdersSchema,
  createReportExportSchema,
  createRiskRemediationPlanSchema,
  curriculumStandardSchema,
  districtLaunchUnitActionSchema,
  hardenAdoptionReadinessSchema,
  hardenLaunchApprovalSchema,
  hardenLaunchReadinessSchema,
  hardenRenewalReadinessSchema,
  reportPeriodSchema,
  signOffTenantLaunchSchema
} from "./enterpriseApiSchemas";
import {
  applyDistrictLaunchUnitAction,
  createCurriculumStandard,
  createEnterpriseReportExport,
  createLaunchApprovalWorkOrders,
  createRiskRemediationPlan,
  getCurriculumCoverageReport,
  getDistrictLaunchConsole,
  getEnterpriseAuditIntegrityReport,
  getEnterpriseAuditLog,
  getEnterpriseLaunchEvidencePacket,
  getEnterpriseProgressAnalytics,
  getEnterpriseRenewalEvidencePacket,
  getEnterpriseRiskRegister,
  getEnterpriseSnapshot,
  getEnterpriseTrustEvidencePacket,
  getEnterpriseUsageReport,
  getGeneratedResourceHistory,
  getStudentAssignments,
  hardenEnterpriseAdoptionReadiness,
  hardenEnterpriseLaunchApproval,
  hardenEnterpriseLaunchReadiness,
  hardenEnterpriseRenewalReadiness,
  scopeEnterpriseSnapshotForActor,
  signOffTenantLaunch,
  updateCurriculumStandard
} from "../enterprise/enterpriseRepository";
import {
  AuthorizationError,
  getEnterpriseActorWithAnyPermission,
  getEnterpriseActorWithPermission
} from "../enterprise/authorization";
import {
  sanitizeEnterpriseSnapshotReferences,
  sanitizeEnterpriseSnapshotSecrets
} from "../enterprise/enterpriseSnapshotScope";
import {
  CreateCurriculumStandardInput,
  CreateEnterpriseReportExportInput,
  CreateLaunchApprovalWorkOrdersInput,
  CreateRiskRemediationPlanInput,
  DistrictLaunchUnitActionInput,
  EnterpriseReportPeriodInput,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseLaunchApprovalInput,
  HardenEnterpriseLaunchReadinessInput,
  HardenEnterpriseRenewalReadinessInput,
  SignOffTenantLaunchInput,
  UpdateCurriculumStandardInput
} from "../../src/features/enterprise/types";

const reportExportOperationKey = "enterprise.reports.exports.create";
const reportExportRoutePath = "/api/enterprise/reports/exports";
type OverviewAuthIngress = Parameters<typeof getEnterpriseActorWithPermission>[1];

export function registerEnterpriseOverviewRoutes(app: EnterpriseRouteRegistrar) {
  app.get("/api/enterprise/snapshot", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "enterprise.read");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(scopeEnterpriseSnapshotForActor(snapshot, actor))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/analytics", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "analytics.read");
  
      response.json({
        success: true,
        analytics: snapshot.analytics
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });

  app.get("/api/enterprise/resources/generated", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "resource.generate");
      const limitParam = queryParam(request.query?.limit);
      const requestedLimit = limitParam ? Number(limitParam) : undefined;

      response.json({
        success: true,
        resources: await getGeneratedResourceHistory({
          limit: Number.isFinite(requestedLimit) ? requestedLimit : undefined
        })
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/risk-register", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "analytics.read");
  
      response.json({
        success: true,
        register: await getEnterpriseRiskRegister(scopeEnterpriseSnapshotForActor(snapshot, actor))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/risk-register/remediation-plan", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createRiskRemediationPlanSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.status(201).json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await createRiskRemediationPlan(
            parsed.data as CreateRiskRemediationPlanInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/progress-analytics", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "analytics.read");
  
      response.json({
        success: true,
        progress: await getEnterpriseProgressAnalytics()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/curriculum/coverage", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "analytics.read");
  
      response.json({
        success: true,
        coverage: await getCurriculumCoverageReport()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/curriculum/standards", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = curriculumStandardSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "curriculum.manage");
  
      response.status(201).json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await createCurriculumStandard(
            parsed.data as CreateCurriculumStandardInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/curriculum/standards/:id", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = curriculumStandardSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "curriculum.manage");
  
      response.json({
        success: true,
        snapshot: sanitizeEnterpriseSnapshotSecrets(
          await updateCurriculumStandard(
            {
              id: routeParam(request.params.id),
              ...parsed.data
            } as UpdateCurriculumStandardInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/implementation-readiness", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        readiness: snapshot.launchReadiness
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/implementation/launch-evidence", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        packet: await getEnterpriseLaunchEvidencePacket()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/district-launch-console", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        console: await getDistrictLaunchConsole()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/implementation/launch-readiness-hardening", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = hardenLaunchReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await hardenEnterpriseLaunchReadiness(
            parsed.data as HardenEnterpriseLaunchReadinessInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/implementation/launch-approval-hardening", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = hardenLaunchApprovalSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await hardenEnterpriseLaunchApproval(
            parsed.data as HardenEnterpriseLaunchApprovalInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/adoption/readiness-hardening", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = hardenAdoptionReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await hardenEnterpriseAdoptionReadiness(
            parsed.data as HardenEnterpriseAdoptionReadinessInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/renewal/readiness-hardening", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = hardenRenewalReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await hardenEnterpriseRenewalReadiness(
            parsed.data as HardenEnterpriseRenewalReadinessInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/district-launch-console/actions", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = districtLaunchUnitActionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await applyDistrictLaunchUnitAction(
            parsed.data as DistrictLaunchUnitActionInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/implementation/sign-off", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = signOffTenantLaunchSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.json({
        success: true,
        packet: sanitizeEnterpriseSnapshotReferences(
          await signOffTenantLaunch(
            parsed.data as SignOffTenantLaunchInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/implementation/launch-approval/work-orders", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createLaunchApprovalWorkOrdersSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "implementation.manage");
  
      response.status(201).json({
        success: true,
        result: sanitizeEnterpriseSnapshotReferences(
          await createLaunchApprovalWorkOrders(
            parsed.data as CreateLaunchApprovalWorkOrdersInput,
            actor,
            snapshot
          )
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/audit-log", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "audit.read");
  
      response.json({
        success: true,
        auditLog: await getEnterpriseAuditLog()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/audit-log/integrity", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "audit.read");
  
      response.json({
        success: true,
        integrity: await getEnterpriseAuditIntegrityReport()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/reports/usage", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = reportPeriodSchema.safeParse({
      periodStart: queryParam(request.query?.periodStart),
      periodEnd: queryParam(request.query?.periodEnd)
    });
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "analytics.read");
  
      response.json({
        success: true,
        report: await getEnterpriseUsageReport(parsed.data)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/reports/renewal-evidence", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = reportPeriodSchema.safeParse({
      periodStart: queryParam(request.query?.periodStart),
      periodEnd: queryParam(request.query?.periodEnd)
    });
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "reports.export");
  
      response.json({
        success: true,
        packet: await getEnterpriseRenewalEvidencePacket(parsed.data as EnterpriseReportPeriodInput)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/reports/trust-evidence", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "reports.export");
  
      response.json({
        success: true,
        packet: await getEnterpriseTrustEvidencePacket()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/reports/exports", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    const parsed = createReportExportSchema.safeParse(request.body);
  
    if (!parsed.success) {
      sendValidationError(response, parsed.error);
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request as unknown as OverviewAuthIngress, "reports.export");

      await runIdempotentEnterpriseMutation({
        actor,
        buildResponseBody: async () => ({
          success: true,
          snapshot: sanitizeEnterpriseSnapshotSecrets(
            await createEnterpriseReportExport(
              parsed.data as CreateEnterpriseReportExportInput,
              actor,
              snapshot
            )
          )
        }),
        failureLogMessage: "Enterprise report export idempotency failure marker failed",
        operationKey: reportExportOperationKey,
        request,
        requestBody: parsed.data,
        requestPath: reportExportRoutePath,
        response,
        responseStatus: 201
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/students/:studentId/assignments", async (request: EnterpriseRouteRequest, response: EnterpriseRouteResponder) => {
    try {
      const studentId = routeParam(request.params.studentId);
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithAnyPermission(snapshot, request as unknown as OverviewAuthIngress, [
        "student.access",
        "assignment.review"
      ]);
  
      if (actor.roles.includes("student") && actor.id !== studentId) {
        throw new AuthorizationError(403, "Students can only read their own assignments.");
      }
  
      response.json({
        success: true,
        assignments: await getStudentAssignments(studentId, actor, snapshot)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
