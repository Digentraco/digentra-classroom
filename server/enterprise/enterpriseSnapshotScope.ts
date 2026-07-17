import { enterpriseSnapshot } from "../../src/features/enterprise/mockEnterpriseData";
import { redactEnterpriseKnownCredentialText } from "../../src/features/enterprise/enterpriseSecretTextRedaction";
import type {
  EnterpriseAuthResult,
  EnterpriseSnapshot,
  EnterpriseRole,
  IdentityProviderDirectorySyncJob,
  OrganizationUnit,
  SsoClaimsEvaluation,
  TemplateLibraryItem
} from "../../src/features/enterprise/types";
import { EnterpriseRepositoryError } from "./enterpriseErrors";
import { normalizeDomain } from "./enterpriseIdentityNormalization";
import type { EnterpriseStateFile } from "./enterpriseStateTypes";

export interface EnterpriseSnapshotScopeActor {
  id: string;
  name: string;
  roles: EnterpriseRole[];
  organizationUnitId?: string;
}

export function normalizeOrganizationUnits(
  organizationUnits: OrganizationUnit[] | undefined,
  tenantId = enterpriseSnapshot.tenant.id
): OrganizationUnit[] {
  const units = organizationUnits?.length
    ? organizationUnits
    : enterpriseSnapshot.organizationUnits;

  return units.map((unit) => ({
    ...unit,
    tenantId: unit.tenantId ?? tenantId,
    status: unit.status ?? "implementation",
    domain: normalizeDomain(unit.domain),
    gradeBands: unit.gradeBands?.length ? unit.gradeBands : ["All"],
    adminUserIds: Array.from(new Set(unit.adminUserIds ?? [])),
    teacherSeatLimit: unit.teacherSeatLimit ?? 0,
    studentLimit: unit.studentLimit ?? 0,
    createdAt: unit.createdAt || new Date().toISOString()
  }));
}

export function defaultOrganizationUnitId(
  snapshot: Partial<EnterpriseSnapshot>
): string | undefined {
  const units = normalizeOrganizationUnits(snapshot.organizationUnits);

  return (
    units.find((unit) => unit.type === "school" && unit.status !== "archived")?.id ??
    units[0]?.id
  );
}

export function sanitizeIdentityProviderDirectorySyncJob(
  job: IdentityProviderDirectorySyncJob
): IdentityProviderDirectorySyncJob {
  return {
    id: job.id,
    tenantId: job.tenantId,
    providerName: job.providerName,
    adapter: job.adapter,
    enabled: job.enabled,
    frequency: job.frequency,
    mode: job.mode,
    status: job.status,
    nextRunAt: job.nextRunAt,
    lastRunAt: job.lastRunAt,
    lastRunStatus: job.lastRunStatus,
    deprovisionMissingUsers: job.deprovisionMissingUsers,
    webhookEnabled: job.webhookEnabled,
    webhookSecretConfigured: job.webhookSecretConfigured,
    sampleUsers: sanitizeEnterpriseSensitiveValue(
      job.sampleUsers,
      new WeakMap<object, unknown>()
    ) as IdentityProviderDirectorySyncJob["sampleUsers"],
    updatedAt: job.updatedAt
  };
}

const sensitiveResponseKeyNames = new Set([
  "accesstoken",
  "apikey",
  "authorization",
  "authorizationcode",
  "authorizationheader",
  "bearer",
  "bearertoken",
  "clientsecret",
  "cookie",
  "cookieheader",
  "credential",
  "credentialhash",
  "credentialref",
  "credentials",
  "csrf",
  "csrftoken",
  "idcookie",
  "idtoken",
  "jwt",
  "jwtassertion",
  "oauthcode",
  "password",
  "privatekey",
  "providercredentials",
  "rawsecret",
  "refreshtoken",
  "samlassertion",
  "samlresponse",
  "secret",
  "secretarn",
  "secrethash",
  "secretpreview",
  "secretref",
  "secretsource",
  "sessioncookie",
  "sessionid",
  "sessiontoken",
  "setcookie",
  "token",
  "tokenhash",
  "tokenpreview",
  "tokenref",
  "webhooksecret",
  "webhooksecrethash",
  "webhooksecretpreview",
  "xsrf",
  "xsrftoken"
]);

const sensitiveClaimsKeyNames = new Set([
  "normalizedclaims",
  "rawclaims"
]);

const safeSensitiveIndicatorKeyNames = new Set([
  "apikeyconfigured",
  "credentialconfigured",
  "credentialexpiresat",
  "credentiallastrotatedat",
  "credentialrotationstatus",
  "credentialstatus",
  "credentialtype",
  "secretconfigured",
  "secretexpiresat",
  "secretlastrotatedat",
  "secretrotationstatus",
  "secretstatus",
  "tokenconfigured",
  "tokenexpiresat",
  "tokenlastrotatedat",
  "tokenstatus",
  "webhooksecretconfigured"
]);

const redactedEnterpriseSnapshotValue = "[redacted]";
const redactedEnterpriseSnapshotField = "[redacted-field]";
const snapshotPrivateKeyBlockPattern =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const snapshotSensitiveAssignmentPattern =
  /\b((?:api[_-]?key|access[_-]?token|client[_-]?secret|refresh[_-]?token|session[_-]?token|webhook[_-]?secret|password|secret|token)\b\s*[:=]\s*)([^&\s,;]+)/gi;
const snapshotSensitiveUrlEncodedAssignmentPattern =
  /(^|[^A-Za-z0-9_]|%3f|%26)((?:api[_-]?key|access[_-]?token|client[_-]?secret|refresh[_-]?token|session[_-]?token|webhook[_-]?secret|password|secret|token)\b\s*%3d\s*)([^\s,;#]+)/gi;

function normalizeResponseKeyName(key: string): string {
  return key.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
}

function isSafeSensitiveIndicatorKey(normalizedKey: string): boolean {
  if (safeSensitiveIndicatorKeyNames.has(normalizedKey)) {
    return true;
  }

  return /(secret|token|credential|apikey)(configured|enabled|required|status|type|expiresat|lastrotatedat|rotationstatus)$/.test(
    normalizedKey
  );
}

function isSensitiveContainerKey(normalizedKey: string): boolean {
  return normalizedKey === "credentials" || normalizedKey.endsWith("providercredentials");
}

function isSensitiveResponseKey(key: string): boolean {
  const normalizedKey = normalizeResponseKeyName(key);

  if (!normalizedKey || isSafeSensitiveIndicatorKey(normalizedKey)) {
    return false;
  }

  if (isSensitiveContainerKey(normalizedKey)) {
    return true;
  }

  if (sensitiveResponseKeyNames.has(normalizedKey)) {
    return true;
  }

  return (
    /(secret|token|password|privatekey|apikey|credential)(hash|ref|source|preview|value|material)?$/.test(
      normalizedKey
    ) ||
    /(authorization|cookie|jwt|saml|oauthcode|authorizationcode|csrf|xsrf)(header|assertion|response|token|cookie|value|material|secret|code)?$/.test(
      normalizedKey
    )
  );
}

function sanitizeEnterpriseSensitiveString(value: string): string {
  return redactEnterpriseKnownCredentialText(value, redactedEnterpriseSnapshotValue)
    .replace(snapshotPrivateKeyBlockPattern, redactedEnterpriseSnapshotValue)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, `Bearer ${redactedEnterpriseSnapshotValue}`)
    .replace(/\bBasic\s+[A-Za-z0-9._~+/-]+=*/gi, `Basic ${redactedEnterpriseSnapshotValue}`)
    .replace(/\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\b/g, redactedEnterpriseSnapshotValue)
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}\b/g, redactedEnterpriseSnapshotValue)
    .replace(/\bsha256:[A-Za-z0-9._~+/-]{8,}\b/gi, `sha256:${redactedEnterpriseSnapshotValue}`)
    .replace(/\bvault:\/\/[^\s,;]+/gi, `vault://${redactedEnterpriseSnapshotValue}`)
    .replace(/\b([a-z][a-z0-9+.-]*):\/\/([^/\s:@]+):([^/\s@]+)@/gi, "$1://[redacted]@")
    .replace(
      snapshotSensitiveUrlEncodedAssignmentPattern,
      (_match, prefix: string) =>
        `${prefix}${redactedEnterpriseSnapshotField}%3D${redactedEnterpriseSnapshotValue}`
    )
    .replace(snapshotSensitiveAssignmentPattern, `$1${redactedEnterpriseSnapshotValue}`);
}

function sanitizeEnterpriseSensitiveValue(
  value: unknown,
  seen: WeakMap<object, unknown>
): unknown {
  if (Array.isArray(value)) {
    const existing = seen.get(value);
    if (existing) {
      return existing;
    }

    const sanitizedArray: unknown[] = [];
    seen.set(value, sanitizedArray);
    sanitizedArray.push(
      ...value.map((item) => sanitizeEnterpriseSensitiveValue(item, seen))
    );
    return sanitizedArray;
  }

  if (typeof value === "string") {
    return sanitizeEnterpriseSensitiveString(value);
  }

  if (value instanceof Date || !isRecord(value)) {
    return value;
  }

  const existing = seen.get(value);
  if (existing) {
    return existing;
  }

  const sanitizedRecord: Record<string, unknown> = {};
  seen.set(value, sanitizedRecord);

  for (const [key, entryValue] of Object.entries(value)) {
    const normalizedKey = normalizeResponseKeyName(key);

    if (sensitiveClaimsKeyNames.has(normalizedKey)) {
      sanitizedRecord[key] = {};
      continue;
    }

    if (isSensitiveResponseKey(key)) {
      if (isSensitiveContainerKey(normalizedKey) && isRecord(entryValue)) {
        sanitizedRecord[key] = sanitizeEnterpriseSensitiveValue(entryValue, seen);
      }
      continue;
    }

    sanitizedRecord[key] = sanitizeEnterpriseSensitiveValue(entryValue, seen);
  }

  return sanitizedRecord;
}

export function sanitizeEnterpriseSnapshotSecrets(
  snapshot: EnterpriseSnapshot
): EnterpriseSnapshot {
  const snapshotWithOptionalJobs = snapshot as EnterpriseSnapshot & {
    idpDirectorySyncJobs?: IdentityProviderDirectorySyncJob[];
  };
  const sanitizedSnapshot = sanitizeEnterpriseSensitiveValue(
    snapshot,
    new WeakMap<object, unknown>()
  ) as EnterpriseSnapshot & {
    idpDirectorySyncJobs?: IdentityProviderDirectorySyncJob[];
  };

  if (!Array.isArray(snapshotWithOptionalJobs.idpDirectorySyncJobs)) {
    return sanitizedSnapshot;
  }

  return {
    ...sanitizedSnapshot,
    idpDirectorySyncJobs: snapshotWithOptionalJobs.idpDirectorySyncJobs.map(
      sanitizeIdentityProviderDirectorySyncJob
    )
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

function sanitizeEnterpriseSnapshotReferencesValue(
  value: unknown,
  seen: WeakMap<object, unknown>
): unknown {
  if (Array.isArray(value)) {
    const existing = seen.get(value);
    if (existing) {
      return existing;
    }

    const sanitizedArray: unknown[] = [];
    seen.set(value, sanitizedArray);
    sanitizedArray.push(
      ...value.map((item) => sanitizeEnterpriseSnapshotReferencesValue(item, seen))
    );
    return sanitizedArray;
  }

  if (typeof value === "string") {
    return sanitizeEnterpriseSensitiveString(value);
  }

  if (!isRecord(value)) {
    return value;
  }

  const existing = seen.get(value);
  if (existing) {
    return existing;
  }

  const sanitizedRecord: Record<string, unknown> = {};
  seen.set(value, sanitizedRecord);

  for (const [key, entryValue] of Object.entries(value)) {
    const normalizedKey = normalizeResponseKeyName(key);

    if (sensitiveClaimsKeyNames.has(normalizedKey)) {
      sanitizedRecord[key] = {};
      continue;
    }

    if (isSensitiveResponseKey(key)) {
      if (isSensitiveContainerKey(normalizedKey) && isRecord(entryValue)) {
        sanitizedRecord[key] = sanitizeEnterpriseSnapshotReferencesValue(entryValue, seen);
      }
      continue;
    }

    sanitizedRecord[key] =
      key === "snapshot" && isRecord(entryValue)
        ? sanitizeEnterpriseSnapshotSecrets(entryValue as unknown as EnterpriseSnapshot)
        : sanitizeEnterpriseSnapshotReferencesValue(entryValue, seen);
  }

  return sanitizedRecord;
}

export function sanitizeEnterpriseSnapshotReferences<T>(value: T): T {
  return sanitizeEnterpriseSnapshotReferencesValue(value, new WeakMap<object, unknown>()) as T;
}

export function sanitizeEnterpriseStateSecrets(
  state: EnterpriseStateFile
): EnterpriseStateFile {
  return {
    ...state,
    snapshot: sanitizeEnterpriseSnapshotSecrets(state.snapshot)
  };
}

export function sanitizeSsoClaimsEvaluationSecrets(
  evaluation: SsoClaimsEvaluation | undefined
): SsoClaimsEvaluation | undefined {
  return evaluation
    ? {
        ...evaluation,
        normalizedClaims: {}
      }
    : undefined;
}

export function sanitizeEnterpriseAuthResultSecrets<Result extends EnterpriseAuthResult>(
  authResult: Result
): Result {
  return {
    ...authResult,
    snapshot: sanitizeEnterpriseSnapshotSecrets(authResult.snapshot),
    ssoEvaluation: sanitizeSsoClaimsEvaluationSecrets(authResult.ssoEvaluation)
  } as Result;
}

export function isTenantWideTemplateRole(actor: EnterpriseSnapshotScopeActor): boolean {
  return actor.roles.some((role) =>
    ["owner", "school_admin", "curriculum_lead"].includes(role)
  );
}

export function resolveOrganizationUnitId(
  snapshot: EnterpriseSnapshot,
  organizationUnitId?: string
): string | undefined {
  const resolvedId = organizationUnitId || defaultOrganizationUnitId(snapshot);

  if (!resolvedId) {
    return undefined;
  }

  const unit = snapshot.organizationUnits.find((item) => item.id === resolvedId);
  if (!unit) {
    throw new EnterpriseRepositoryError(404, "Organization unit was not found.");
  }

  if (unit.status === "archived") {
    throw new EnterpriseRepositoryError(409, "Archived organization units cannot receive new records.");
  }

  return unit.id;
}

export function organizationUnitNameFor(
  snapshot: EnterpriseSnapshot,
  organizationUnitId?: string
): string | undefined {
  return organizationUnitId
    ? snapshot.organizationUnits.find((unit) => unit.id === organizationUnitId)?.name
    : undefined;
}

export function assertOrganizationScopeAccess(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseSnapshotScopeActor,
  organizationUnitId?: string
): void {
  if (!organizationUnitId || isTenantWideTemplateRole(actor)) {
    return;
  }

  if (actor.organizationUnitId === organizationUnitId) {
    return;
  }

  const unit = snapshot.organizationUnits.find((item) => item.id === organizationUnitId);
  const parentId = unit?.parentId;

  if (parentId && actor.organizationUnitId === parentId) {
    return;
  }

  throw new EnterpriseRepositoryError(
    403,
    "Actor cannot publish or submit resources for this organization scope."
  );
}

export function resolveScopedOrganizationUnitId(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseSnapshotScopeActor,
  organizationUnitId?: string
): string | undefined {
  const resolvedId = resolveOrganizationUnitId(
    snapshot,
    organizationUnitId ?? actor.organizationUnitId
  );
  assertOrganizationScopeAccess(snapshot, actor, resolvedId);
  return resolvedId;
}

export function isTemplateVisibleToActor(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseSnapshotScopeActor,
  template: TemplateLibraryItem
): boolean {
  if (isTenantWideTemplateRole(actor)) {
    return true;
  }

  if (
    template.visibility === "private" &&
    (template.createdById === actor.id || template.createdByName === actor.name)
  ) {
    return true;
  }

  if (template.visibility === "private") {
    return false;
  }

  if (template.visibility === "district") {
    return true;
  }

  if (!template.organizationUnitId) {
    return true;
  }

  if (actor.organizationUnitId === template.organizationUnitId) {
    return true;
  }

  const templateUnit = snapshot.organizationUnits.find(
    (unit) => unit.id === template.organizationUnitId
  );

  return Boolean(templateUnit?.parentId && templateUnit.parentId === actor.organizationUnitId);
}

export function scopeEnterpriseSnapshotForActor(
  snapshot: EnterpriseSnapshot,
  actor: EnterpriseSnapshotScopeActor
): EnterpriseSnapshot {
  if (actor.roles.includes("student")) {
    const student = snapshot.students.find((item) => item.id === actor.id);

    return {
      ...snapshot,
      students: student ? [student] : [],
      assignments: student
        ? snapshot.assignments.filter(
            (assignment) =>
              assignment.classroomId === student.classroomId && assignment.studentVisible
          )
        : [],
      studentSubmissions: snapshot.studentSubmissions.filter(
        (submission) => submission.studentId === actor.id
      ),
      idpDirectorySyncJobs: [],
      idpDirectoryEventQueue: [],
      enterpriseIncidents: [],
      serviceHealthChecks: [],
      continuityBackups: [],
      restoreDrills: [],
      legalDocuments: [],
      supportCases: [],
      accessibilityArtifacts: [],
      templates: []
    };
  }

  return {
    ...snapshot,
    idpDirectorySyncJobs: snapshot.idpDirectorySyncJobs.map(sanitizeIdentityProviderDirectorySyncJob),
    templates: snapshot.templates.filter((template) =>
      isTemplateVisibleToActor(snapshot, actor, template)
    )
  };
}
