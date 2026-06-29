import { describe, expect, it } from "vitest";
import {
  PRODUCTION_RUNBOOKS_SCHEMA,
  validateProductionRunbooksCatalog
} from "../../scripts/verify/enterprise-production-runbooks-contract.mjs";

function runbookFixture(overrides: Record<string, unknown> = {}) {
  return {
    backupOwnerRole: "engineering-owner",
    communicationPlan: {
      customerStatusPage: true,
      executiveUpdateRequired: true,
      internalChannel: "incident-response"
    },
    evidenceArtifacts: [
      "work/enterprise-production-readiness-report.json",
      "work/cloudflare-protected-deployment-report.json"
    ],
    id: "production-deploy",
    lastReviewedAt: "2026-06-29T12:00:00.000Z",
    nextReviewDueAt: "2026-09-27T12:00:00.000Z",
    owaspMappings: [
      "OWASP API1:2023 - Broken Object Level Authorization"
    ],
    ownerRole: "operations-owner",
    preflightChecks: [
      {
        command: "npm run verify:enterprise:production-release",
        name: "protected-release"
      },
      {
        command: "npm run deploy:cloudflare-api:dry-run",
        name: "dry-run"
      },
      {
        command: "npm run verify:enterprise-signed-artifacts",
        name: "signed-artifacts"
      }
    ],
    reviewCadenceDays: 90,
    rollbackSteps: [
      {
        command: "wrangler versions deploy --config wrangler.api.jsonc --env production <previous-worker-version-id>",
        name: "rollback-worker"
      }
    ],
    severity: "sev2",
    steps: [
      {
        command: "npm run cloudflare:live-edge:evidence:collect",
        name: "collect-live-edge"
      },
      {
        command: "npm run verify:cloudflare-protected-deployment",
        name: "protected-deployment"
      },
      {
        command: "npm run verify:enterprise-runtime-e2e-evidence:env",
        name: "runtime-e2e"
      }
    ],
    stopConditions: [
      "Protected release gate fails",
      "Cloudflare live edge evidence fails"
    ],
    title: "Cloudflare Production Deployment",
    triggers: [
      "Approved protected production release",
      "Cloudflare Worker version promotion"
    ],
    ...overrides
  };
}

function catalogFixture(overrides: Record<string, unknown> = {}) {
  const runbooks = [
    runbookFixture(),
    runbookFixture({
      id: "production-rollback",
      preflightChecks: [
        { command: "npm run verify:cloudflare-protected-deployment", name: "previous-version" },
        { command: "npm run verify:enterprise-runtime-e2e-evidence:env", name: "runtime" },
        { command: "npm run verify:cloudflare-live-edge-evidence:env", name: "edge" }
      ],
      steps: [
        { command: "npm run verify:enterprise-production-config:env", name: "freeze-flags" },
        {
          command: "wrangler versions deploy --config wrangler.api.jsonc --env production <previous-worker-version-id>",
          name: "rollback-worker"
        },
        { command: "npm run verify:cloudflare-protected-deployment", name: "verify" }
      ],
      title: "Protected Production Rollback"
    }),
    runbookFixture({
      backupOwnerRole: "security-owner",
      id: "database-restore",
      ownerRole: "database-owner",
      preflightChecks: [
        { command: "npm run verify:enterprise-database-provider-recovery-evidence", name: "provider" },
        { command: "npm run verify:enterprise-backup-key-custody:env", name: "key" },
        {
          command: "npm run verify:enterprise-database-credential-isolation-live-evidence:env",
          name: "credentials"
        }
      ],
      steps: [
        { command: "npm run db:restore-drill -- --require-encrypted-backup", name: "restore" },
        { command: "npm run db:archive-ops-evidence", name: "archive" },
        { command: "npm run verify:enterprise-database-promotion-evidence", name: "promotion" }
      ],
      title: "Managed PostgreSQL Restore"
    }),
    runbookFixture({
      backupOwnerRole: "operations-owner",
      id: "incident-response",
      ownerRole: "security-owner",
      preflightChecks: [
        { command: "npm run verify:enterprise-tabletop-incident-drill", name: "tabletop" },
        { command: "npm run smoke:enterprise-audit", name: "audit" },
        { command: "npm run verify:enterprise-secops-provenance", name: "provenance" }
      ],
      steps: [
        { command: "npm run smoke:enterprise-incident", name: "open-incident" },
        { command: "npm run verify:enterprise-runtime-e2e-evidence:env", name: "runtime" },
        { command: "npm run verify:enterprise-live-response-redaction:env", name: "redaction" }
      ],
      title: "Enterprise Incident Response"
    }),
    runbookFixture({
      backupOwnerRole: "engineering-owner",
      id: "secret-rotation",
      ownerRole: "security-owner",
      preflightChecks: [
        { command: "npm run verify:enterprise-production-config:env", name: "config" },
        { command: "npm run verify:enterprise-provider-credential-rotation", name: "rotation" },
        { command: "npm run verify:enterprise-backup-key-custody:env", name: "key" }
      ],
      steps: [
        { command: "npm run verify:enterprise-provider-credential-rotation", name: "rotate" },
        { command: "npm run verify:enterprise-production-config:env", name: "config-after" },
        { command: "npm run verify:enterprise-runtime-e2e-evidence:env", name: "runtime" }
      ],
      title: "Production Secret Rotation"
    }),
    runbookFixture({
      backupOwnerRole: "operations-owner",
      id: "ai-provider-outage",
      ownerRole: "ai-operations-owner",
      preflightChecks: [
        { command: "npm run verify:enterprise-ai-provider-resilience", name: "resilience" },
        { command: "npm run verify:enterprise-ai-worker", name: "worker" },
        { command: "npm run verify:enterprise-ai-provider-observability", name: "observability" }
      ],
      steps: [
        { command: "npm run verify:enterprise-ai-eval-failover", name: "failover" },
        { command: "npm run verify:enterprise-ai-worker", name: "worker" },
        { command: "npm run db:archive-ai-ops-evidence", name: "archive" }
      ],
      title: "AI Provider Outage"
    }),
    runbookFixture({
      backupOwnerRole: "database-owner",
      id: "tenant-isolation-response",
      ownerRole: "security-owner",
      preflightChecks: [
        { command: "npm run verify:enterprise-object-auth", name: "object-auth" },
        { command: "npm run verify:enterprise-route-auth", name: "route-auth" },
        {
          command: "npm run verify:enterprise-database-credential-isolation-live-evidence:env",
          name: "credentials"
        }
      ],
      steps: [
        { command: "npm run verify:enterprise-session-authority-live-evidence:env", name: "session" },
        { command: "npm run verify:enterprise-live-response-redaction:env", name: "redaction" },
        { command: "npm run smoke:enterprise-audit", name: "audit" }
      ],
      title: "Tenant Isolation Response"
    })
  ];

  return {
    changeControl: {
      approvalRequired: true,
      minimumApproverRoles: [
        "engineering-owner",
        "operations-owner",
        "security-owner"
      ],
      ticketPrefix: "RUNBOOK"
    },
    lastReviewedAt: "2026-06-29T12:00:00.000Z",
    nextReviewDueAt: "2026-09-27T12:00:00.000Z",
    runbooks,
    schema: PRODUCTION_RUNBOOKS_SCHEMA,
    ...overrides
  };
}

describe("enterprise production runbooks contract", () => {
  it("accepts complete production runbooks for deploy, rollback, restore, incident, secrets, AI outage, and tenant isolation", () => {
    expect(
      validateProductionRunbooksCatalog(catalogFixture(), {
        now: "2026-06-29T12:30:00.000Z"
      })
    ).toMatchObject({
      issues: [],
      requiredRunbookCount: 7,
      runbookCount: 7,
      status: "valid"
    });
  });

  it("rejects missing required runbooks and duplicate runbook ids", () => {
    const catalog = catalogFixture();

    catalog.runbooks = catalog.runbooks.filter((runbook) => runbook.id !== "database-restore");
    catalog.runbooks.push({
      ...catalog.runbooks[0]
    });

    expect(
      validateProductionRunbooksCatalog(catalog, {
        now: "2026-06-29T12:30:00.000Z"
      }).issues
    ).toEqual(
      expect.arrayContaining([
        "catalog:duplicate-runbook-id",
        "catalog:missing-runbook:database-restore"
      ])
    );
  });

  it("rejects stale reviews and missing owner separation", () => {
    const catalog = catalogFixture({
      runbooks: [
        runbookFixture({
          backupOwnerRole: "operations-owner",
          lastReviewedAt: "2025-01-01T00:00:00.000Z",
          nextReviewDueAt: "2025-04-01T00:00:00.000Z"
        })
      ]
    });

    expect(
      validateProductionRunbooksCatalog(catalog, {
        now: "2026-06-29T12:30:00.000Z"
      }).issues
    ).toEqual(
      expect.arrayContaining([
        "catalog:missing-runbook:production-rollback",
        "runbook:production-deploy:next-review-overdue",
        "runbook:production-deploy:owner-and-backup-not-separated",
        "runbook:production-deploy:review-overdue"
      ])
    );
  });

  it("rejects raw secrets, localhost references, and placeholders in runbooks", () => {
    const catalog = catalogFixture({
      runbooks: [
        runbookFixture({
          evidenceArtifacts: [
            "work/enterprise-production-readiness-report.json",
            "https://example.com/evidence.json"
          ],
          steps: [
            { command: "DATABASE_URL=postgres://user:password@localhost:5432/app npm test", name: "bad" },
            { command: "npm run verify:cloudflare-protected-deployment", name: "verify" },
            { command: "TODO rotate secret later", name: "todo" }
          ]
        })
      ]
    });

    expect(
      validateProductionRunbooksCatalog(catalog, {
        now: "2026-06-29T12:30:00.000Z"
      }).issues
    ).toEqual(
      expect.arrayContaining([
        "runbook:production-deploy:invalid-evidence-artifact:1",
        "secret-like-value:runbooks.0.steps.0.command",
        "placeholder-value:runbooks.0.steps.2.command"
      ])
    );
  });

  it("rejects runbooks that omit required executable evidence commands", () => {
    const catalog = catalogFixture({
      runbooks: [
        runbookFixture({
          preflightChecks: [
            { command: "npm run lint", name: "lint" },
            { command: "npm run typecheck", name: "typecheck" },
            { command: "npm run test:unit", name: "unit" }
          ],
          steps: [
            { command: "npm run verify:enterprise-production-config:env", name: "config" },
            { command: "npm run verify:enterprise-runtime-e2e-evidence:env", name: "runtime" },
            { command: "npm run verify:cloudflare-protected-deployment", name: "deploy" }
          ]
        })
      ]
    });

    expect(
      validateProductionRunbooksCatalog(catalog, {
        now: "2026-06-29T12:30:00.000Z"
      }).issues
    ).toEqual(
      expect.arrayContaining([
        "runbook:production-deploy:missing-required-command:npm run cloudflare:live-edge:evidence:collect",
        "runbook:production-deploy:missing-required-command:npm run deploy:cloudflare-api:dry-run",
        "runbook:production-deploy:missing-required-command:npm run verify:enterprise:production-release"
      ])
    );
  });
});
