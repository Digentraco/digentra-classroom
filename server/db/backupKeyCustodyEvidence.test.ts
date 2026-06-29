import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  BACKUP_KEY_CUSTODY_EVIDENCE_SCHEMA,
  buildBackupKeyCustodyEvidenceGate,
  DEFAULT_BACKUP_KEY_CUSTODY_EVIDENCE_PATH,
  resolveBackupKeyCustodyEvidencePath
} from "../../scripts/lib/backupKeyCustodyEvidence.mjs";

const rootDir = process.cwd();

function backupKeyCustodyFixture(overrides: Record<string, unknown> = {}) {
  return {
    approvals: [
      {
        approvedAt: "2026-06-29T10:55:00.000Z",
        reviewerSha256: `sha256:${"5".repeat(64)}`,
        role: "database-owner",
        ticket: "CHG-2026-0629-DBKEY"
      },
      {
        approvedAt: "2026-06-29T10:56:00.000Z",
        reviewerSha256: `sha256:${"6".repeat(64)}`,
        role: "security-owner",
        ticket: "CHG-2026-0629-DBKEY"
      }
    ],
    backupEvidence: {
      encryptedBackupCommand: "npm run db:backup:encrypted",
      promotionGateCommand: "npm run verify:enterprise-database-promotion-evidence",
      restoreDrillCommand: "npm run db:restore-drill -- --require-encrypted-backup"
    },
    capturedAt: "2026-06-29T10:50:00.000Z",
    custodians: [
      {
        identitySha256: `sha256:${"1".repeat(64)}`,
        mfaRequired: true,
        reviewedAt: "2026-06-20T10:00:00.000Z",
        role: "database-owner"
      },
      {
        identitySha256: `sha256:${"2".repeat(64)}`,
        mfaRequired: true,
        reviewedAt: "2026-06-20T10:00:00.000Z",
        role: "security-owner"
      },
      {
        identitySha256: `sha256:${"3".repeat(64)}`,
        mfaRequired: true,
        reviewedAt: "2026-06-20T10:00:00.000Z",
        role: "recovery-owner"
      }
    ],
    environment: "production",
    expiresAt: "2026-06-29T11:50:00.000Z",
    kmsKey: {
      alias: "prod/postgres/logical-backup-envelope",
      keyIdSha256: `sha256:${"4".repeat(64)}`,
      lastRotatedAt: "2026-06-15T09:00:00.000Z",
      nextRotationDueAt: "2026-08-15T09:00:00.000Z",
      provider: "external_kms",
      region: "us-east-1",
      rotationEnabled: true
    },
    recoveryOwnership: {
      breakGlassReviewedAt: "2026-06-20T10:00:00.000Z",
      escalationPolicySha256: `sha256:${"8".repeat(64)}`,
      primaryOwnerRole: "database-owner",
      restoreRunbookSha256: `sha256:${"7".repeat(64)}`,
      secondaryOwnerRole: "security-owner"
    },
    rotation: {
      cadenceDays: 90,
      emergencyRotationRunbookSha256: `sha256:${"9".repeat(64)}`,
      lastRotationDrillAt: "2026-06-10T10:00:00.000Z"
    },
    schema: BACKUP_KEY_CUSTODY_EVIDENCE_SCHEMA,
    separationOfDuties: {
      backupOperatorCannotDecryptAlone: true,
      productionBreakGlassReviewed: true,
      restoreOperatorRequiresApproval: true
    },
    source: {
      capturedBy: "github-actions",
      changeTicket: "CHG-2026-0629-DBKEY",
      evidenceArtifacts: [
        {
          label: "kms-key-policy",
          path: "work/backup-key-custody/kms-key-policy.json",
          sha256: `sha256:${"a".repeat(64)}`
        },
        {
          label: "rotation-approval",
          path: "work/backup-key-custody/rotation-approval.json",
          sha256: `sha256:${"b".repeat(64)}`
        }
      ],
      kind: "kms-api"
    },
    ...overrides
  };
}

describe("backup key custody evidence path guard", () => {
  it("keeps backup key custody evidence under work by default", () => {
    expect(resolveBackupKeyCustodyEvidencePath(undefined, { rootDir })).toEqual({
      path: path.join(rootDir, DEFAULT_BACKUP_KEY_CUSTODY_EVIDENCE_PATH),
      relativePath: DEFAULT_BACKUP_KEY_CUSTODY_EVIDENCE_PATH
    });
  });

  it("rejects remote or non-work evidence paths", () => {
    expect(
      resolveBackupKeyCustodyEvidencePath("https://example.com/key-custody.json", {
        rootDir
      })
    ).toEqual({
      error: "Backup key custody evidence path must be a local JSON artifact."
    });
    expect(
      resolveBackupKeyCustodyEvidencePath("/Users/operator/key-custody.json", {
        rootDir
      })
    ).toMatchObject({
      error: "Backup key custody evidence path must stay under work/."
    });
  });
});

describe("backup key custody evidence guard", () => {
  it("accepts fresh KMS-backed key custody, rotation, ownership, and recovery evidence", () => {
    expect(
      buildBackupKeyCustodyEvidenceGate(backupKeyCustodyFixture(), {
        now: "2026-06-29T11:00:00.000Z"
      })
    ).toMatchObject({
      environment: "production",
      issues: [],
      kmsProvider: "external_kms",
      status: "valid"
    });
  });

  it("rejects raw backup keys, connection strings, and secret-bearing fields", () => {
    expect(
      buildBackupKeyCustodyEvidenceGate(
        backupKeyCustodyFixture({
          rawKey: "DATABASE_BACKUP_ENCRYPTION_KEY=super-secret",
          source: {
            capturedBy: "github-actions",
            changeTicket: "CHG-2026-0629-DBKEY",
            databaseUrl: "postgres://digentra_app:secret@db.example/digentra",
            evidenceArtifacts: [
              {
                label: "kms-key-policy",
                path: "work/backup-key-custody/kms-key-policy.json",
                sha256: `sha256:${"a".repeat(64)}`
              }
            ],
            kind: "kms-api"
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "secret-like-key:rawKey",
        "secret-like-key:source.databaseUrl",
        "secret-like-value:rawKey",
        "secret-like-value:source.databaseUrl"
      ])
    );
  });

  it("rejects stale evidence, future capture times, and expired approvals", () => {
    expect(
      buildBackupKeyCustodyEvidenceGate(
        backupKeyCustodyFixture({
          approvals: [
            {
              approvedAt: "2026-06-29T12:00:00.000Z",
              reviewerSha256: `sha256:${"5".repeat(64)}`,
              role: "database-owner",
              ticket: "CHG-2026-0629-DBKEY"
            }
          ],
          capturedAt: "2026-06-29T12:00:00.000Z",
          expiresAt: "2026-06-29T10:30:00.000Z"
        }),
        {
          maxAgeMinutes: 30,
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "approval-approved-at-in-future:0",
        "backup-key-custody-evidence-expired",
        "captured-at-in-future",
        "missing-approval-role:security-owner"
      ])
    );
  });

  it("rejects missing custodians, disabled rotation, and stale drills", () => {
    expect(
      buildBackupKeyCustodyEvidenceGate(
        backupKeyCustodyFixture({
          custodians: [],
          kmsKey: {
            alias: "prod/postgres/logical-backup-envelope",
            keyIdSha256: `sha256:${"4".repeat(64)}`,
            lastRotatedAt: "2026-01-01T09:00:00.000Z",
            nextRotationDueAt: "2026-12-01T09:00:00.000Z",
            provider: "external_kms",
            region: "us-east-1",
            rotationEnabled: false
          },
          rotation: {
            cadenceDays: 120,
            emergencyRotationRunbookSha256: "not-a-sha",
            lastRotationDrillAt: "2025-01-01T10:00:00.000Z"
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "invalid-emergency-rotation-runbook-sha256",
        "invalid-rotation-cadence-days",
        "kms-key-rotation-overdue",
        "kms-next-rotation-too-far",
        "kms-rotation-not-enabled",
        "missing-custodian-role:database-owner",
        "missing-custodian-role:recovery-owner",
        "missing-custodian-role:security-owner",
        "missing-custodians",
        "rotation-drill-stale"
      ])
    );
  });

  it("rejects weak recovery ownership and missing separation of duties", () => {
    expect(
      buildBackupKeyCustodyEvidenceGate(
        backupKeyCustodyFixture({
          recoveryOwnership: {
            breakGlassReviewedAt: "2026-06-20T10:00:00.000Z",
            escalationPolicySha256: "not-a-sha",
            primaryOwnerRole: "database-owner",
            restoreRunbookSha256: "not-a-sha",
            secondaryOwnerRole: "database-owner"
          },
          separationOfDuties: {
            backupOperatorCannotDecryptAlone: false,
            productionBreakGlassReviewed: false,
            restoreOperatorRequiresApproval: false
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "invalid-escalation-policy-sha256",
        "invalid-restore-runbook-sha256",
        "recovery-owner-roles-not-separated",
        "separation-of-duties-not-enforced:backupOperatorCannotDecryptAlone",
        "separation-of-duties-not-enforced:productionBreakGlassReviewed",
        "separation-of-duties-not-enforced:restoreOperatorRequiresApproval"
      ])
    );
  });

  it("rejects backup evidence commands that do not run the real encrypted backup and restore gates", () => {
    expect(
      buildBackupKeyCustodyEvidenceGate(
        backupKeyCustodyFixture({
          backupEvidence: {
            encryptedBackupCommand: "echo encrypted",
            promotionGateCommand: "npm test",
            restoreDrillCommand: "npm run db:restore-drill"
          }
        }),
        {
          now: "2026-06-29T11:00:00.000Z"
        }
      ).issues
    ).toEqual(
      expect.arrayContaining([
        "invalid-backup-evidence-command:encryptedBackupCommand",
        "invalid-backup-evidence-command:promotionGateCommand",
        "invalid-backup-evidence-command:restoreDrillCommand"
      ])
    );
  });
});
