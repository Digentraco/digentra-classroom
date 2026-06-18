import type { PoolClient } from "pg";
import { legacyIdToUuid } from "../db/legacyIds";
import { getPostgresPool, withPostgresTransaction } from "../db/pool";
import type {
  AiSafetyEvaluation,
  AuditLogEntry,
  EnterpriseSnapshot,
  LmsIntegration,
  PolicyDecision
} from "../../src/features/enterprise/types";
import { loadState } from "./enterpriseRepositoryKernel";
import { mirrorEnterpriseIdentityStateToPostgres } from "./enterprisePostgresIdentityWrites";
import { shouldUsePostgresEnterpriseState } from "./enterpriseRuntimeBackend";

export interface GovernanceMirrorSummary {
  aiSafetyEvaluations: number;
  integrations: number;
  policyDecisions: number;
}

function json(value: unknown): string {
  return JSON.stringify(value ?? {});
}

function timestamp(value: unknown, fallback = new Date().toISOString()): string {
  return typeof value === "string" && value ? value : fallback;
}

function userUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_user", legacyId);
}

function integrationUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_integration", legacyId);
}

function aiGenerationJobUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_ai_generation_job", legacyId);
}

function policyDecisionUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_policy_decision", legacyId);
}

function tenantUuid(legacyId: string | undefined): string {
  return legacyIdToUuid("enterprise_tenant", legacyId);
}

async function resolveTenantId(
  client: PoolClient,
  tenantExternalKey: string
): Promise<string> {
  const expectedTenantId = tenantUuid(tenantExternalKey);

  await client.query("SELECT set_config('app.tenant_id', $1, true)", [expectedTenantId]);

  const result = await client.query<{ id: string }>(
    `
      SELECT id
      FROM enterprise_tenants
      WHERE id = $1 AND external_key = $2 AND deleted_at IS NULL
      LIMIT 1
    `,
    [expectedTenantId, tenantExternalKey]
  );
  const tenantId = result.rows[0]?.id;

  if (!tenantId) {
    throw new Error(`PostgreSQL tenant ${tenantExternalKey} was not found.`);
  }

  return tenantId;
}

function policyDecisionSeverity(decision: PolicyDecision): "info" | "warning" | "critical" {
  if (decision.effect === "block") {
    return "critical";
  }

  if (decision.requiresApproval) {
    return "warning";
  }

  return "info";
}

async function syncIntegrations(
  client: PoolClient,
  tenantId: string,
  integrations: LmsIntegration[]
): Promise<void> {
  const databaseIds = integrations.map((integration) => integrationUuid(integration.id));

  for (const integration of integrations) {
    await client.query(
      `
        INSERT INTO enterprise_integrations (
          id, tenant_id, external_key, integration_type, provider_key, status,
          config, created_at, updated_at
        )
        VALUES ($1, $2, $3, 'lms', $4, $5, $6, now(), now())
        ON CONFLICT (tenant_id, integration_type, provider_key) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          status = EXCLUDED.status,
          config = EXCLUDED.config,
          updated_at = now()
      `,
      [
        integrationUuid(integration.id),
        tenantId,
        integration.id,
        integration.id,
        integration.status,
        json(integration)
      ]
    );
  }

  await client.query(
    `
      DELETE FROM enterprise_integrations
      WHERE tenant_id = $1
        AND integration_type = 'lms'
        AND NOT (id = ANY($2::uuid[]))
    `,
    [tenantId, databaseIds]
  );
}

export async function syncAiSafetyEvaluations(
  client: PoolClient,
  tenantId: string,
  evaluations: AiSafetyEvaluation[]
): Promise<void> {
  for (const evaluation of evaluations) {
    const providerKey = evaluation.modelProvider || "demo";

    await client.query(
      `
        INSERT INTO enterprise_ai_providers (provider_key, display_name, status, config)
        VALUES ($1, $2, 'sandbox', '{}'::jsonb)
        ON CONFLICT (provider_key) DO NOTHING
      `,
      [providerKey, providerKey === "demo" ? "Demo Generator" : providerKey]
    );

    await client.query(
      `
        INSERT INTO enterprise_ai_generation_jobs (
          id, tenant_id, external_key, requested_by_user_id, provider_key,
          model_id, status, external_request_id, prompt_hash, input, output,
          metadata, created_at, updated_at, completed_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'succeeded', $7, $8, $9, $10, $11, $12, $12, $12)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          requested_by_user_id = EXCLUDED.requested_by_user_id,
          provider_key = EXCLUDED.provider_key,
          model_id = EXCLUDED.model_id,
          external_request_id = EXCLUDED.external_request_id,
          prompt_hash = EXCLUDED.prompt_hash,
          input = EXCLUDED.input,
          output = EXCLUDED.output,
          metadata = EXCLUDED.metadata,
          created_at = LEAST(enterprise_ai_generation_jobs.created_at, EXCLUDED.created_at),
          updated_at = GREATEST(enterprise_ai_generation_jobs.updated_at, EXCLUDED.updated_at),
          completed_at = GREATEST(
            EXCLUDED.completed_at,
            LEAST(enterprise_ai_generation_jobs.created_at, EXCLUDED.created_at)
          )
      `,
      [
        aiGenerationJobUuid(evaluation.id),
        tenantId,
        evaluation.id,
        evaluation.generatedById ? userUuid(evaluation.generatedById) : null,
        providerKey,
        evaluation.modelProvider || "demo",
        evaluation.id,
        evaluation.inputFingerprint ?? null,
        json({
          sourceTopic: evaluation.sourceTopic
        }),
        json(evaluation),
        json({
          aiSafetyEvaluationId: evaluation.id,
          resourceId: evaluation.resourceId,
          resourceTitle: evaluation.resourceTitle
        }),
        timestamp(evaluation.checkedAt)
      ]
    );
  }
}

async function syncPolicyDecisions(
  client: PoolClient,
  tenantId: string,
  decisions: PolicyDecision[]
): Promise<void> {
  const databaseIds = decisions.map((decision) => policyDecisionUuid(decision.id));

  for (const decision of decisions) {
    await client.query(
      `
        INSERT INTO enterprise_policy_decisions (
          id, tenant_id, external_key, actor_user_id, action, effect, severity,
          reasons, context, created_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO UPDATE SET
          external_key = EXCLUDED.external_key,
          actor_user_id = EXCLUDED.actor_user_id,
          action = EXCLUDED.action,
          effect = EXCLUDED.effect,
          severity = EXCLUDED.severity,
          reasons = EXCLUDED.reasons,
          context = EXCLUDED.context
      `,
      [
        policyDecisionUuid(decision.id),
        tenantId,
        decision.id,
        decision.actorId ? userUuid(decision.actorId) : null,
        decision.action,
        decision.effect,
        policyDecisionSeverity(decision),
        json(decision.reasons ?? []),
        json({
          allowed: decision.allowed,
          actorName: decision.actorName,
          entityId: decision.entityId,
          entityType: decision.entityType,
          legacyDecision: decision,
          legacyId: decision.id,
          requestId: decision.requestId,
          requiresApproval: decision.requiresApproval,
          ruleIds: decision.ruleIds
        }),
        timestamp(decision.createdAt)
      ]
    );
  }

  await client.query(
    `
      DELETE FROM enterprise_policy_decisions
      WHERE tenant_id = $1 AND NOT (id = ANY($2::uuid[]))
    `,
    [tenantId, databaseIds]
  );
}

export function buildGovernanceMirrorSummary(
  snapshot: EnterpriseSnapshot
): GovernanceMirrorSummary {
  return {
    aiSafetyEvaluations: snapshot.aiSafetyEvaluations.length,
    integrations: snapshot.integrations.length,
    policyDecisions: snapshot.policyDecisions.length
  };
}

export async function syncEnterpriseGovernanceSnapshotToPostgres(
  snapshot: EnterpriseSnapshot
): Promise<void> {
  await withPostgresTransaction(async (client) => {
    const tenantId = await resolveTenantId(client, snapshot.tenant.id);
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    await syncIntegrations(client, tenantId, snapshot.integrations);
    await syncAiSafetyEvaluations(client, tenantId, snapshot.aiSafetyEvaluations);
    await syncPolicyDecisions(client, tenantId, snapshot.policyDecisions);
  }, getPostgresPool());
}

export async function mirrorEnterpriseGovernanceStateToPostgres(
  snapshot: EnterpriseSnapshot,
  auditLog: AuditLogEntry[]
): Promise<void> {
  await withPostgresTransaction(async () => {
    await mirrorEnterpriseIdentityStateToPostgres(snapshot, auditLog);
    await syncEnterpriseGovernanceSnapshotToPostgres(snapshot);
  }, getPostgresPool());
}

export async function maybeMirrorEnterpriseGovernanceSnapshotToPostgres(
  snapshot: EnterpriseSnapshot
): Promise<EnterpriseSnapshot> {
  if (!shouldUsePostgresEnterpriseState()) {
    return snapshot;
  }

  const state = await loadState({ bypassCache: true });
  await mirrorEnterpriseGovernanceStateToPostgres(snapshot, state.auditLog);
  return snapshot;
}

export async function maybeMirrorEnterpriseGovernanceResultToPostgres<
  Result extends { snapshot: EnterpriseSnapshot }
>(result: Result): Promise<Result> {
  await maybeMirrorEnterpriseGovernanceSnapshotToPostgres(result.snapshot);
  return result;
}
