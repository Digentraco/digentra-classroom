import { Express, Request, Response } from "express";
import { queryParam, routeParam, sendRouteError } from "./enterpriseRouteUtils";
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
  getAuthorizedEnterpriseActor,
  getEnterpriseActorWithPermission
} from "../enterprise/authorization";
import {
  CreateCurriculumStandardInput,
  CreateEnterpriseReportExportInput,
  CreateLaunchApprovalWorkOrdersInput,
  CreateRiskRemediationPlanInput,
  DistrictLaunchUnitActionInput,
  EnterpriseReportPeriodInput,
  EnterpriseRole,
  HardenEnterpriseAdoptionReadinessInput,
  HardenEnterpriseLaunchApprovalInput,
  HardenEnterpriseLaunchReadinessInput,
  HardenEnterpriseRenewalReadinessInput,
  SignOffTenantLaunchInput,
  UpdateCurriculumStandardInput
} from "../../src/features/enterprise/types";

const staffReadRoles: EnterpriseRole[] = [
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "reviewer"
];

export function registerEnterpriseOverviewRoutes(app: Express) {
  app.get("/api/enterprise/snapshot", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getAuthorizedEnterpriseActor(snapshot, request, staffReadRoles);
  
      response.json({
        success: true,
        snapshot: scopeEnterpriseSnapshotForActor(snapshot, actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/analytics", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "analytics.read");
  
      response.json({
        success: true,
        analytics: snapshot.analytics
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/risk-register", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "analytics.read");
  
      response.json({
        success: true,
        register: await getEnterpriseRiskRegister(scopeEnterpriseSnapshotForActor(snapshot, actor))
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/risk-register/remediation-plan", async (request: Request, response: Response) => {
    const parsed = createRiskRemediationPlanSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.status(201).json({
        success: true,
        result: await createRiskRemediationPlan(
          parsed.data as CreateRiskRemediationPlanInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/progress-analytics", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "analytics.read");
  
      response.json({
        success: true,
        progress: await getEnterpriseProgressAnalytics()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/curriculum/coverage", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "analytics.read");
  
      response.json({
        success: true,
        coverage: await getCurriculumCoverageReport()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/curriculum/standards", async (request: Request, response: Response) => {
    const parsed = curriculumStandardSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "curriculum.manage");
  
      response.status(201).json({
        success: true,
        snapshot: await createCurriculumStandard(
          parsed.data as CreateCurriculumStandardInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.patch("/api/enterprise/curriculum/standards/:id", async (request: Request, response: Response) => {
    const parsed = curriculumStandardSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "curriculum.manage");
  
      response.json({
        success: true,
        snapshot: await updateCurriculumStandard(
          {
            id: routeParam(request.params.id),
            ...parsed.data
          } as UpdateCurriculumStandardInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/implementation-readiness", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        readiness: snapshot.launchReadiness
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/implementation/launch-evidence", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        packet: await getEnterpriseLaunchEvidencePacket()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/district-launch-console", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        console: await getDistrictLaunchConsole()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/implementation/launch-readiness-hardening", async (request: Request, response: Response) => {
    const parsed = hardenLaunchReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        result: await hardenEnterpriseLaunchReadiness(
          parsed.data as HardenEnterpriseLaunchReadinessInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/implementation/launch-approval-hardening", async (request: Request, response: Response) => {
    const parsed = hardenLaunchApprovalSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        result: await hardenEnterpriseLaunchApproval(
          parsed.data as HardenEnterpriseLaunchApprovalInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/adoption/readiness-hardening", async (request: Request, response: Response) => {
    const parsed = hardenAdoptionReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        result: await hardenEnterpriseAdoptionReadiness(
          parsed.data as HardenEnterpriseAdoptionReadinessInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/renewal/readiness-hardening", async (request: Request, response: Response) => {
    const parsed = hardenRenewalReadinessSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        result: await hardenEnterpriseRenewalReadiness(
          parsed.data as HardenEnterpriseRenewalReadinessInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/district-launch-console/actions", async (request: Request, response: Response) => {
    const parsed = districtLaunchUnitActionSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        result: await applyDistrictLaunchUnitAction(
          parsed.data as DistrictLaunchUnitActionInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/implementation/sign-off", async (request: Request, response: Response) => {
    const parsed = signOffTenantLaunchSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.json({
        success: true,
        packet: await signOffTenantLaunch(parsed.data as SignOffTenantLaunchInput, actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/implementation/launch-approval/work-orders", async (request: Request, response: Response) => {
    const parsed = createLaunchApprovalWorkOrdersSchema.safeParse(request.body ?? {});
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "implementation.manage");
  
      response.status(201).json({
        success: true,
        result: await createLaunchApprovalWorkOrders(
          parsed.data as CreateLaunchApprovalWorkOrdersInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/audit-log", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "audit.read");
  
      response.json({
        success: true,
        auditLog: await getEnterpriseAuditLog()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/audit-log/integrity", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "audit.read");
  
      response.json({
        success: true,
        integrity: await getEnterpriseAuditIntegrityReport()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/reports/usage", async (request: Request, response: Response) => {
    const parsed = reportPeriodSchema.safeParse({
      periodStart: queryParam(request.query.periodStart),
      periodEnd: queryParam(request.query.periodEnd)
    });
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "analytics.read");
  
      response.json({
        success: true,
        report: await getEnterpriseUsageReport(parsed.data)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/reports/renewal-evidence", async (request: Request, response: Response) => {
    const parsed = reportPeriodSchema.safeParse({
      periodStart: queryParam(request.query.periodStart),
      periodEnd: queryParam(request.query.periodEnd)
    });
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "reports.export");
  
      response.json({
        success: true,
        packet: await getEnterpriseRenewalEvidencePacket(parsed.data as EnterpriseReportPeriodInput)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/reports/trust-evidence", async (request: Request, response: Response) => {
    try {
      const snapshot = await getEnterpriseSnapshot();
      getEnterpriseActorWithPermission(snapshot, request, "reports.export");
  
      response.json({
        success: true,
        packet: await getEnterpriseTrustEvidencePacket()
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.post("/api/enterprise/reports/exports", async (request: Request, response: Response) => {
    const parsed = createReportExportSchema.safeParse(request.body);
  
    if (!parsed.success) {
      response.status(400).json({
        success: false,
        error: parsed.error.issues.map((issue) => issue.message).join(" ")
      });
      return;
    }
  
    try {
      const snapshot = await getEnterpriseSnapshot();
      const actor = getEnterpriseActorWithPermission(snapshot, request, "reports.export");
  
      response.status(201).json({
        success: true,
        snapshot: await createEnterpriseReportExport(
          parsed.data as CreateEnterpriseReportExportInput,
          actor
        )
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
  
  app.get("/api/enterprise/students/:studentId/assignments", async (request: Request, response: Response) => {
    try {
      const studentId = routeParam(request.params.studentId);
      const snapshot = await getEnterpriseSnapshot();
      const actor = getAuthorizedEnterpriseActor(snapshot, request, [
        "owner",
        "school_admin",
        "curriculum_lead",
        "teacher",
        "student"
      ]);
  
      if (actor.roles.includes("student") && actor.id !== studentId) {
        throw new AuthorizationError(403, "Students can only read their own assignments.");
      }
  
      response.json({
        success: true,
        assignments: await getStudentAssignments(studentId, actor)
      });
    } catch (error) {
      sendRouteError(response, error);
    }
  });
}
