import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { ClipboardCheck, KeyRound, MailPlus, ShieldCheck, UserCog } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  EnterprisePermission,
  AccessReviewFinding,
  EnterpriseInvitation,
  EnterpriseRole,
  EnterpriseSession,
  RolePermissionMatrixItem
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

const staffRoles: EnterpriseRole[] = [
  "owner",
  "school_admin",
  "curriculum_lead",
  "teacher",
  "reviewer"
];

const permissionLabels: Record<EnterprisePermission, string> = {
  "enterprise.read": "Read workspace",
  "workspace.manage": "Manage workspace",
  "resource.generate": "Generate resources",
  "resource.export_pdf": "Export PDFs",
  "assignment.create": "Create assignments",
  "assignment.lms_sync": "Sync LMS",
  "assignment.review": "Review submissions",
  "approval.submit": "Submit reviews",
  "approval.review": "Review approvals",
  "template.publish": "Publish templates",
  "curriculum.manage": "Manage curriculum",
  "roster.manage": "Manage roster",
  "analytics.read": "Read analytics",
  "security.manage": "Manage security",
  "branding.manage": "Manage branding",
  "audit.read": "Read audit log",
  "data.manage": "Manage data",
  "billing.manage": "Manage billing",
  "reports.export": "Export reports",
  "implementation.manage": "Manage rollout",
  "student.access": "Student access"
};

function formatRole(role: EnterpriseRole) {
  return role.replace(/_/g, " ");
}

function formatStatus(session: EnterpriseSession) {
  if (session.status !== "active") {
    return session.status;
  }

  return new Date(session.expiresAt).getTime() <= Date.now() ? "expired" : "active";
}

function roleTone(role: RolePermissionMatrixItem) {
  if (role.locked) {
    return "success" as const;
  }

  return role.permissions.includes("security.manage") ? "warning" : "neutral";
}

function invitationTone(invitation: EnterpriseInvitation) {
  if (invitation.status === "accepted") {
    return "success" as const;
  }

  if (invitation.status === "pending") {
    return "warning" as const;
  }

  return invitation.status === "revoked" ? "danger" as const : "neutral";
}

function findingTone(finding: AccessReviewFinding) {
  if (finding.status === "resolved") {
    return "success" as const;
  }

  if (finding.severity === "critical") {
    return "danger" as const;
  }

  return finding.severity === "warning" ? "warning" as const : "neutral";
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Access request failed.";
}

export function AccessControlScreen() {
  const {
    snapshot,
    auditLog,
    createInvitation,
    revokeInvitation,
    acceptInvitation,
    createDemoSession,
    createAccessReview,
    completeAccessReview,
    updateRolePermissions,
    updateUserRoles,
    revokeSession,
    loadAuditLog,
    isSaving
  } = useEnterpriseStore();
  const [selectedRole, setSelectedRole] = useState<EnterpriseRole>("teacher");
  const [permissionDraft, setPermissionDraft] = useState<EnterprisePermission[]>();
  const [selectedAccountId, setSelectedAccountId] = useState(snapshot.user.id);
  const [roleDraft, setRoleDraft] = useState<EnterpriseRole[]>();
  const [inviteName, setInviteName] = useState("Sam Rivera");
  const [inviteEmail, setInviteEmail] = useState("sam.rivera@northview.edu");
  const [inviteRoles, setInviteRoles] = useState<EnterpriseRole[]>(["teacher"]);
  const [inviteOrganizationUnitId, setInviteOrganizationUnitId] = useState<string>();
  const [accessReviewNote, setAccessReviewNote] = useState("Reviewed privileged accounts, sessions, and stale access findings.");
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();

  useEnterpriseHydration();

  useEffect(() => {
    void loadAuditLog();
  }, [loadAuditLog]);

  const selectedRoleItem =
    snapshot.rolePermissions.find((item) => item.role === selectedRole) ??
    snapshot.rolePermissions[0];
  const selectedPermissions = permissionDraft ?? selectedRoleItem.permissions;
  const accounts = useMemo(
    () => [
      {
        id: snapshot.user.id,
        name: snapshot.user.name,
        email: snapshot.user.email,
        roles: snapshot.user.roles
      },
      ...snapshot.teachers.map((teacher) => ({
        id: teacher.id,
        name: teacher.name,
        email: teacher.email,
        roles: teacher.roles
      }))
    ],
    [snapshot.teachers, snapshot.user]
  );
  const selectedAccount = accounts.find((account) => account.id === selectedAccountId) ?? accounts[0];
  const selectedAccountRoles = roleDraft ?? selectedAccount.roles;
  const selectedInviteOrganizationUnitId =
    inviteOrganizationUnitId ??
    snapshot.organizationUnits.find((unit) => unit.status !== "archived")?.id;
  const accessAuditEvents = useMemo(
    () =>
      auditLog.filter((entry) =>
        [
          "rbac.role_permissions.updated",
          "rbac.user_roles.updated",
          "invitation.created",
          "invitation.accepted",
          "invitation.revoked",
          "session.created",
          "session.revoked",
          "access.review.created",
          "access.review.completed"
        ].includes(entry.action)
      ),
    [auditLog]
  );
  const latestAccessReview = snapshot.accessReviews[0];
  const openAccessFindings = latestAccessReview?.findings.filter((finding) => finding.status === "open") ?? [];
  const criticalAccessFindings = openAccessFindings.filter((finding) => finding.severity === "critical");

  function togglePermission(permission: EnterprisePermission) {
    if (selectedRoleItem.locked) {
      return;
    }

    setPermissionDraft((current) => {
      const permissions = current ?? selectedRoleItem.permissions;
      return permissions.includes(permission)
        ? permissions.filter((item) => item !== permission)
        : [...permissions, permission];
    });
  }

  function toggleRole(role: EnterpriseRole) {
    if (role === "owner" && selectedAccount.id === snapshot.user.id) {
      return;
    }

    setRoleDraft((current) => {
      const roles = current ?? selectedAccount.roles;

      if (roles.includes(role)) {
        return roles.filter((item) => item !== role);
      }

      return [...roles, role];
    });
  }

  function toggleInviteRole(role: EnterpriseRole) {
    setInviteRoles((roles) => {
      if (roles.includes(role)) {
        return roles.filter((item) => item !== role);
      }

      return [...roles, role];
    });
  }

  async function saveRolePermissions() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (selectedRoleItem.locked) {
      setLocalError("Owner permissions are locked.");
      return;
    }

    if (!selectedPermissions.length) {
      setLocalError("Choose at least one permission for this role.");
      return;
    }

    await updateRolePermissions({
      role: selectedRoleItem.role,
      permissions: selectedPermissions
    });
    setPermissionDraft(undefined);
    setSuccessMessage(`${selectedRoleItem.label} permissions were saved.`);
  }

  async function saveAccountRoles() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!selectedAccountRoles.length) {
      setLocalError("Choose at least one staff role.");
      return;
    }

    await updateUserRoles({
      userId: selectedAccount.id,
      roles: selectedAccountRoles
    });
    setRoleDraft(undefined);
    setSuccessMessage(`${selectedAccount.name} roles were saved.`);
  }

  async function sendInvitation() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!inviteEmail.trim()) {
      setLocalError("Invitation email is required.");
      return;
    }

    if (!inviteRoles.length) {
      setLocalError("Choose at least one invitation role.");
      return;
    }

    try {
      await createInvitation({
        email: inviteEmail,
        name: inviteName.trim() || undefined,
        roles: inviteRoles,
        organizationUnitId: selectedInviteOrganizationUnitId,
        expiresInDays: 7
      });
      setInviteEmail(`staff.${Date.now()}@northview.edu`);
      setSuccessMessage("Invitation was created.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function accept(invitation: EnterpriseInvitation) {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await acceptInvitation({
        invitationId: invitation.id,
        acceptanceCode: invitation.tokenPreview,
        deviceName: "Accepted from Access Control"
      });
      setSuccessMessage("Invitation was accepted and a session was created.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function revokeInvite(invitationId: string) {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await revokeInvitation(invitationId);
      setSuccessMessage("Invitation was revoked.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function createSession() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await createDemoSession({
        userId: selectedAccount.id,
        deviceName: "Access Control demo browser"
      });
      setSuccessMessage("Demo session was created.");
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function startAccessReview() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      const result = await createAccessReview();
      setSuccessMessage(
        `Access review opened with ${result.review.findings.length} finding(s).`
      );
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function finishAccessReview() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!latestAccessReview) {
      setLocalError("Create an access review first.");
      return;
    }

    if (!accessReviewNote.trim()) {
      setLocalError("Completion note is required.");
      return;
    }

    try {
      const result = await completeAccessReview({
        id: latestAccessReview.id,
        completionNote: accessReviewNote,
        resolvedFindingIds: latestAccessReview.findings.map((finding) => finding.id)
      });
      setSuccessMessage(
        `Access review completed with ${result.review.resolvedFindingCount ?? 0} resolved finding(s).`
      );
    } catch (error) {
      setLocalError(errorText(error));
    }
  }

  async function revoke(sessionId: string) {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    await revokeSession(sessionId);
    setSuccessMessage("Session was revoked.");
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <UserCog size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Access Control</Text>
        <Text style={styles.subtitle}>
          Role permissions, staff access, and active enterprise sessions.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {localError ? <Text style={styles.errorText}>{localError}</Text> : null}
      {successMessage ? (
        <View style={styles.successBox}>
          <Text style={styles.successTitle}>Saved</Text>
          <Text style={styles.successText}>{successMessage}</Text>
        </View>
      ) : null}

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Role Permission Matrix</Text>
          <ShieldCheck size={18} color={colors.textMuted} />
        </View>

        <View style={styles.chipRow}>
          {snapshot.rolePermissions.map((role) => (
            <SelectChip
              key={role.role}
              label={role.label}
              selected={selectedRole === role.role}
              onPress={() => {
                setSelectedRole(role.role);
                setPermissionDraft(undefined);
              }}
            />
          ))}
        </View>

        <View style={styles.roleSummary}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>{selectedRoleItem.label}</Text>
            <Text style={styles.rowMeta}>{selectedRoleItem.description}</Text>
          </View>
          <StatusPill
            label={`${selectedRoleItem.permissions.length} permissions`}
            tone={roleTone(selectedRoleItem)}
          />
        </View>

        <View style={styles.permissionGrid}>
          {(Object.keys(permissionLabels) as EnterprisePermission[]).map((permission) => (
            <SelectChip
              key={permission}
              label={permissionLabels[permission]}
              selected={selectedPermissions.includes(permission)}
              disabled={selectedRoleItem.locked}
              onPress={() => togglePermission(permission)}
              style={styles.permissionChip}
            />
          ))}
        </View>

        <PrimaryButton
          label={isSaving ? "Saving..." : "Save Role Permissions"}
          disabled={isSaving || selectedRoleItem.locked}
          onPress={() => void saveRolePermissions()}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Staff Role Assignment</Text>
          <KeyRound size={18} color={colors.textMuted} />
        </View>

        <View style={styles.chipRow}>
          {accounts.map((account) => (
            <SelectChip
              key={account.id}
              label={account.name}
              selected={selectedAccount.id === account.id}
              onPress={() => {
                setSelectedAccountId(account.id);
                setRoleDraft(undefined);
              }}
            />
          ))}
        </View>

        <View style={styles.roleSummary}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>{selectedAccount.name}</Text>
            <Text style={styles.rowMeta}>{selectedAccount.email}</Text>
          </View>
          <StatusPill label={selectedAccountRoles.map(formatRole).join(", ")} />
        </View>

        <View style={styles.chipRow}>
          {staffRoles.map((role) => (
            <SelectChip
              key={role}
              label={formatRole(role)}
              selected={selectedAccountRoles.includes(role)}
              disabled={role === "owner" && selectedAccount.id !== snapshot.user.id}
              onPress={() => toggleRole(role)}
            />
          ))}
        </View>

        <PrimaryButton
          label={isSaving ? "Saving..." : "Save Staff Roles"}
          disabled={isSaving}
          onPress={() => void saveAccountRoles()}
        />
        <PrimaryButton
          label={isSaving ? "Saving..." : "Create Demo Session"}
          variant="secondary"
          disabled={isSaving}
          onPress={() => void createSession()}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Invitation Lifecycle</Text>
          <MailPlus size={18} color={colors.textMuted} />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Staff Name</Text>
          <TextInput
            value={inviteName}
            onChangeText={setInviteName}
            placeholder="Sam Rivera"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Staff Email</Text>
          <TextInput
            value={inviteEmail}
            onChangeText={setInviteEmail}
            placeholder="teacher@northview.edu"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={styles.input}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Invitation Roles</Text>
          <View style={styles.chipRow}>
            {staffRoles.filter((role) => role !== "owner").map((role) => (
              <SelectChip
                key={role}
                label={formatRole(role)}
                selected={inviteRoles.includes(role)}
                onPress={() => toggleInviteRole(role)}
              />
            ))}
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Organization Unit</Text>
          <View style={styles.chipRow}>
            {snapshot.organizationUnits.map((unit) => (
              <SelectChip
                key={unit.id}
                label={unit.name}
                selected={selectedInviteOrganizationUnitId === unit.id}
                disabled={unit.status === "archived"}
                onPress={() => setInviteOrganizationUnitId(unit.id)}
                style={styles.unitChip}
              />
            ))}
          </View>
        </View>

        <PrimaryButton
          label={isSaving ? "Saving..." : "Create Invitation"}
          disabled={isSaving}
          onPress={() => void sendInvitation()}
        />

        {snapshot.invitations.map((invitation) => (
          <View key={invitation.id} style={styles.invitationRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{invitation.name || invitation.email}</Text>
              <Text style={styles.rowMeta}>
                {invitation.email} - {invitation.roles.map(formatRole).join(", ")}
              </Text>
              <Text style={styles.rowMeta}>
                Code {invitation.tokenPreview} - expires {new Date(invitation.expiresAt).toLocaleDateString()}
              </Text>
            </View>
            <View style={styles.invitationActions}>
              <StatusPill
                label={invitation.status}
                tone={invitationTone(invitation)}
              />
              <PrimaryButton
                label={invitation.status === "pending" ? "Accept" : "Done"}
                variant="secondary"
                disabled={isSaving || invitation.status !== "pending"}
                onPress={() => void accept(invitation)}
                style={styles.compactButton}
              />
              <PrimaryButton
                label="Revoke"
                variant="danger"
                disabled={isSaving || invitation.status !== "pending"}
                onPress={() => void revokeInvite(invitation.id)}
                style={styles.compactButton}
              />
            </View>
          </View>
        ))}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Access Review</Text>
          <ClipboardCheck size={18} color={colors.textMuted} />
        </View>
        <View style={styles.proofGrid}>
          <View style={styles.proofItem}>
            <Text style={styles.proofValue}>{latestAccessReview?.status ?? "none"}</Text>
            <Text style={styles.proofLabel}>Status</Text>
          </View>
          <View style={styles.proofItem}>
            <Text style={styles.proofValue}>{latestAccessReview?.privilegedAccounts ?? 0}</Text>
            <Text style={styles.proofLabel}>Privileged</Text>
          </View>
          <View style={styles.proofItem}>
            <Text style={styles.proofValue}>{openAccessFindings.length}</Text>
            <Text style={styles.proofLabel}>Open findings</Text>
          </View>
          <View style={styles.proofItem}>
            <Text style={styles.proofValue}>{criticalAccessFindings.length}</Text>
            <Text style={styles.proofLabel}>Critical</Text>
          </View>
        </View>

        {latestAccessReview ? (
          <View style={styles.reviewSummary}>
            <Text style={styles.rowTitle}>
              {new Date(latestAccessReview.periodStart).toLocaleDateString()} -{" "}
              {new Date(latestAccessReview.periodEnd).toLocaleDateString()}
            </Text>
            <Text style={styles.rowMeta}>
              Reviewed by {latestAccessReview.reviewerName}; {latestAccessReview.activeSessions} active session(s),{" "}
              {latestAccessReview.deprovisionedAccounts} deprovisioned account(s).
            </Text>
          </View>
        ) : (
          <Text style={styles.body}>No access review has been opened yet.</Text>
        )}

        {latestAccessReview?.findings.slice(0, 4).map((finding) => (
          <View key={finding.id} style={styles.findingRow}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{finding.issue}</Text>
              <Text style={styles.rowMeta}>{finding.recommendedAction}</Text>
            </View>
            <StatusPill label={finding.status === "resolved" ? "resolved" : finding.severity} tone={findingTone(finding)} />
          </View>
        ))}

        {latestAccessReview && latestAccessReview.status === "open" ? (
          <View style={styles.field}>
            <Text style={styles.label}>Completion Note</Text>
            <TextInput
              value={accessReviewNote}
              onChangeText={setAccessReviewNote}
              placeholder="Attestation note"
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
          </View>
        ) : null}

        <View style={styles.buttonRow}>
          <PrimaryButton
            label={isSaving ? "Creating..." : "Create Review"}
            disabled={isSaving}
            onPress={() => void startAccessReview()}
            style={styles.flexButton}
          />
          <PrimaryButton
            label={isSaving ? "Completing..." : "Complete Review"}
            variant="secondary"
            disabled={isSaving || !latestAccessReview || latestAccessReview.status !== "open"}
            onPress={() => void finishAccessReview()}
            style={styles.flexButton}
          />
        </View>
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Active Sessions</Text>
        {snapshot.sessions.map((session) => {
          const status = formatStatus(session);

          return (
            <View key={session.id} style={styles.sessionRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{session.userName}</Text>
                <Text style={styles.rowMeta}>
                  {session.deviceName} - {session.ipAddress}
                </Text>
                <Text style={styles.rowMeta}>
                  Last seen {new Date(session.lastSeenAt).toLocaleString()}
                </Text>
              </View>
              <View style={styles.sessionActions}>
                <StatusPill
                  label={status}
                  tone={status === "active" ? "success" : "neutral"}
                />
                <PrimaryButton
                  label={status === "active" ? "Revoke" : "Revoked"}
                  variant="secondary"
                  disabled={isSaving || status !== "active"}
                  onPress={() => void revoke(session.id)}
                  style={styles.revokeButton}
                />
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Access Audit</Text>
        {accessAuditEvents.length ? (
          accessAuditEvents.slice(0, 5).map((entry) => (
            <View key={entry.id} style={styles.auditRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{entry.action.replace(/\./g, " ")}</Text>
                <Text style={styles.rowMeta}>
                  {entry.actorName} - {new Date(entry.createdAt).toLocaleString()}
                </Text>
              </View>
              <StatusPill label={entry.entityId || entry.entityType} />
            </View>
          ))
        ) : (
          <Text style={styles.body}>No access-control changes recorded yet.</Text>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  mark: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.body, color: colors.textMuted },
  panel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  panelTitle: { ...typography.h3, color: colors.text },
  field: { gap: spacing.sm },
  label: { ...typography.label, color: colors.text },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    ...typography.body
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  permissionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  permissionChip: {
    flexGrow: 1,
    minWidth: "46%"
  },
  unitChip: {
    flexGrow: 1,
    minWidth: "46%"
  },
  buttonRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  flexButton: {
    flex: 1,
    minWidth: 148
  },
  proofGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  proofItem: {
    flexGrow: 1,
    minWidth: 124,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.sm
  },
  proofValue: { ...typography.h3, color: colors.text },
  proofLabel: { ...typography.caption, color: colors.textMuted },
  reviewSummary: {
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  findingRow: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  roleSummary: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  sessionRow: {
    minHeight: 90,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  sessionActions: {
    width: 104,
    gap: spacing.sm,
    alignItems: "stretch"
  },
  invitationRow: {
    minHeight: 112,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  invitationActions: {
    width: 96,
    gap: spacing.sm,
    alignItems: "stretch"
  },
  revokeButton: {
    minHeight: 38,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm
  },
  compactButton: {
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm
  },
  auditRow: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  rowCopy: { flex: 1, gap: 2 },
  rowTitle: { ...typography.label, color: colors.text },
  rowMeta: { ...typography.caption, color: colors.textMuted },
  body: { ...typography.body, color: colors.text },
  errorText: { ...typography.label, color: colors.danger },
  successBox: {
    gap: 2,
    borderWidth: 1,
    borderColor: "#bde5c8",
    borderRadius: 8,
    backgroundColor: "#eaf7ed",
    padding: spacing.md
  },
  successTitle: { ...typography.label, color: colors.success },
  successText: { ...typography.caption, color: colors.textMuted }
});
