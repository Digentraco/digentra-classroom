import { API_BASE_URL } from "@/config/appConfig";
import {
  commitLocalEnterpriseState,
  localEnterpriseState
} from "./enterpriseApiLocalState";
import {
  enterpriseFetch,
  enterpriseHeaders
} from "./enterpriseApiRuntime";
import {
  parseEnterpriseResponse,
  parseEnterpriseSnapshotResponse,
  parseEnterpriseResultWithSnapshot
} from "./enterpriseApiResponse";
import { EnterpriseApiError } from "./enterpriseApiErrors";
import { createLocalAuditLogEntry } from "./enterpriseLocalAuditLogEntry";
import { withEnterpriseSnapshotDefaults } from "./enterpriseLocalSnapshotDefaults";
import {
  buildLocalTemplateLineageReport as buildLocalTemplateLineageReportFromInputs
} from "./enterpriseLocalTemplateLineage";
import { runLocalTemplateAssignmentPipeline } from "./enterpriseLocalTemplateAssignmentPipeline";
import { runLocalTemplateGovernanceUpdate } from "./enterpriseLocalTemplateGovernanceUpdate";
import { runLocalTemplatePublish } from "./enterpriseLocalTemplatePublish";
import { runLocalTemplateUse } from "./enterpriseLocalTemplateUse";
import { runLocalTemplateVersionCreation } from "./enterpriseLocalTemplateVersionCreation";
import { runLocalTemplateVersionRollback } from "./enterpriseLocalTemplateVersionRollback";
import { buildTemplateAssignmentRequestBody } from "./enterpriseTemplateAssignmentRequest";
import {
  buildUpdateTemplateGovernanceRequestBody,
  buildUseTemplateRequestBody
} from "./enterpriseTemplateGovernanceRequest";
import {
  hydrateEnterpriseTemplateAssignmentMutationResult,
  hydrateEnterpriseTemplateMutationResult,
  hydrateEnterpriseTemplateGovernanceMutationResult,
  hydrateEnterpriseTemplateRollbackMutationResult,
  hydrateEnterpriseTemplateVersionMutationResult,
  type EnterpriseTemplateAssignmentMutationWireResult,
  type EnterpriseTemplateMutationWireResult,
  type EnterpriseTemplateGovernanceMutationWireResult,
  type EnterpriseTemplateRollbackMutationWireResult,
  type EnterpriseTemplateVersionMutationWireResult
} from "./enterpriseTemplateGovernanceMutationResult";
import {
  buildCreateTemplateVersionRequestBody,
  buildRollbackTemplateVersionRequestBody
} from "./enterpriseTemplateVersionRequest";
import type {
  CreateTemplateVersionInput,
  EnterpriseSnapshot,
  PublishTemplateInput,
  RollbackTemplateVersionInput,
  TemplateAssignmentPipelineInput,
  TemplateAssignmentPipelineResult,
  TemplateLineageReport,
  TemplateVersionMutationResult,
  UpdateTemplateGovernanceInput,
  UseTemplateInput
} from "./types";

export async function fetchEnterpriseTemplateLineage(
  templateId: string
): Promise<TemplateLineageReport> {
  if (!API_BASE_URL) {
    const template = localEnterpriseState.snapshot.templates.find((item) => item.id === templateId);

    if (!template) {
      throw new EnterpriseApiError("Template was not found.");
    }

    return buildLocalTemplateLineageReportFromInputs({
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      template,
      actor: {
        createdById: localEnterpriseState.snapshot.user.id,
        createdByName: localEnterpriseState.snapshot.user.name
      }
    });
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/templates/${encodeURIComponent(templateId)}/lineage`,
    {
      headers: enterpriseHeaders(true)
    }
  );
  const lineage = await parseEnterpriseResponse<TemplateLineageReport>(response, "lineage");

  return {
    ...lineage,
    template: withEnterpriseSnapshotDefaults({
      ...localEnterpriseState.snapshot,
      templates: [lineage.template]
    }).templates[0]
  };
}

export async function createEnterpriseTemplateVersion(
  input: CreateTemplateVersionInput
): Promise<TemplateVersionMutationResult> {
  if (!API_BASE_URL) {
    const result = runLocalTemplateVersionCreation({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      template: result.template,
      lineage: result.lineage
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/templates/${encodeURIComponent(input.id)}/versions`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildCreateTemplateVersionRequestBody(input))
    }
  );

  const payload = await response.clone().json().catch(() => undefined) as
    | {
        result?: EnterpriseTemplateVersionMutationWireResult;
        success?: boolean;
      }
    | undefined;

  if (payload?.success !== true || !payload.result) {
    return parseEnterpriseResultWithSnapshot<TemplateVersionMutationResult>(response, {
      normalizeSnapshot: withEnterpriseSnapshotDefaults
    });
  }

  if (payload.result.snapshot) {
    return hydrateEnterpriseTemplateVersionMutationResult(
      localEnterpriseState.snapshot,
      {
        ...payload.result,
        snapshot: withEnterpriseSnapshotDefaults(payload.result.snapshot)
      }
    );
  }

  return hydrateEnterpriseTemplateVersionMutationResult(
    localEnterpriseState.snapshot,
    payload.result
  );
}

export async function rollbackEnterpriseTemplateVersion(
  input: RollbackTemplateVersionInput
): Promise<TemplateVersionMutationResult> {
  if (!API_BASE_URL) {
    const result = runLocalTemplateVersionRollback({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      template: result.template,
      lineage: result.lineage,
      approval: result.approval
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/templates/${encodeURIComponent(input.id)}/rollback`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildRollbackTemplateVersionRequestBody(input))
    }
  );

  const payload = await response.clone().json().catch(() => undefined) as
    | {
        result?: EnterpriseTemplateRollbackMutationWireResult;
        success?: boolean;
      }
    | undefined;

  if (payload?.success !== true || !payload.result) {
    return parseEnterpriseResultWithSnapshot<TemplateVersionMutationResult>(response, {
      normalizeSnapshot: withEnterpriseSnapshotDefaults
    });
  }

  if (payload.result.snapshot) {
    return hydrateEnterpriseTemplateRollbackMutationResult(
      localEnterpriseState.snapshot,
      {
        ...payload.result,
        snapshot: withEnterpriseSnapshotDefaults(payload.result.snapshot)
      }
    );
  }

  return hydrateEnterpriseTemplateRollbackMutationResult(
    localEnterpriseState.snapshot,
    payload.result
  );

}

export async function createEnterpriseAssignmentFromTemplate(
  input: TemplateAssignmentPipelineInput
): Promise<TemplateAssignmentPipelineResult> {
  if (!API_BASE_URL) {
    const result = runLocalTemplateAssignmentPipeline({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return {
      snapshot: result.snapshot,
      assignment: result.assignment,
      template: result.template,
      status: result.status,
      blockers: result.blockers,
      warnings: result.warnings
    };
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/templates/${encodeURIComponent(input.templateId)}/assign`,
    {
      method: "POST",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildTemplateAssignmentRequestBody(input))
    }
  );

  const payload = await response.clone().json().catch(() => undefined) as
    | {
        result?: EnterpriseTemplateAssignmentMutationWireResult;
        success?: boolean;
      }
    | undefined;

  if (payload?.success !== true || !payload.result) {
    return parseEnterpriseResultWithSnapshot<TemplateAssignmentPipelineResult>(response, {
      normalizeSnapshot: withEnterpriseSnapshotDefaults
    });
  }

  if (payload.result.snapshot) {
    return hydrateEnterpriseTemplateAssignmentMutationResult(
      localEnterpriseState.snapshot,
      {
        ...payload.result,
        snapshot: withEnterpriseSnapshotDefaults(payload.result.snapshot)
      }
    );
  }

  return hydrateEnterpriseTemplateAssignmentMutationResult(
    localEnterpriseState.snapshot,
    payload.result
  );
}

export async function publishEnterpriseTemplate(
  input: PublishTemplateInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalTemplatePublish({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/templates`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(input)
  });

  const payload = await response.clone().json().catch(() => undefined) as
    | {
        result?: EnterpriseTemplateMutationWireResult;
        snapshot?: EnterpriseSnapshot;
        success?: boolean;
      }
    | undefined;

  if (payload?.success === true && payload.snapshot) {
    return parseEnterpriseSnapshotResponse(response);
  }

  if (payload?.success !== true || !payload.result) {
    return parseEnterpriseSnapshotResponse(response);
  }

  return hydrateEnterpriseTemplateMutationResult(
    localEnterpriseState.snapshot,
    payload.result
  );
}

export async function recordEnterpriseTemplateUse(
  input: UseTemplateInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalTemplateUse({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(`${API_BASE_URL}/api/enterprise/templates/${encodeURIComponent(input.id)}/use`, {
    method: "POST",
    headers: enterpriseHeaders(true),
    body: JSON.stringify(buildUseTemplateRequestBody(input))
  });

  const payload = await response.clone().json().catch(() => undefined) as
    | {
        result?: EnterpriseTemplateMutationWireResult;
        snapshot?: EnterpriseSnapshot;
        success?: boolean;
      }
    | undefined;

  if (payload?.success === true && payload.snapshot) {
    return parseEnterpriseSnapshotResponse(response);
  }

  if (payload?.success !== true || !payload.result) {
    return parseEnterpriseSnapshotResponse(response);
  }

  return hydrateEnterpriseTemplateMutationResult(
    localEnterpriseState.snapshot,
    payload.result
  );
}

export async function updateEnterpriseTemplateGovernance(
  input: UpdateTemplateGovernanceInput
): Promise<EnterpriseSnapshot> {
  if (!API_BASE_URL) {
    const result = runLocalTemplateGovernanceUpdate({
      input,
      snapshot: localEnterpriseState.snapshot,
      auditLog: localEnterpriseState.auditLog,
      createAuditLogEntry: createLocalAuditLogEntry
    });
    commitLocalEnterpriseState(result);

    return localEnterpriseState.snapshot;
  }

  const response = await enterpriseFetch(
    `${API_BASE_URL}/api/enterprise/templates/${encodeURIComponent(input.id)}/governance`,
    {
      method: "PATCH",
      headers: enterpriseHeaders(true),
      body: JSON.stringify(buildUpdateTemplateGovernanceRequestBody(input))
    }
  );

  const payload = await response.clone().json().catch(() => undefined) as
    | {
        result?: EnterpriseTemplateGovernanceMutationWireResult;
        snapshot?: EnterpriseSnapshot;
        success?: boolean;
      }
    | undefined;

  if (payload?.success === true && payload.snapshot) {
    return parseEnterpriseSnapshotResponse(response);
  }

  if (payload?.success !== true || !payload.result) {
    return parseEnterpriseSnapshotResponse(response);
  }

  return hydrateEnterpriseTemplateGovernanceMutationResult(
    localEnterpriseState.snapshot,
    payload.result
  );
}
