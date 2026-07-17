import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  AlertTriangle,
  ClipboardCheck,
  KeyRound,
  MailPlus,
  RotateCcw,
  ShieldCheck,
  UserCog
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import type { EnterpriseInvitationCreationResponse } from "@/features/enterprise/enterpriseInvitationCredentialRecoveryContract";
import { enterpriseInvitationAcceptanceCodeForView } from "@/features/enterprise/enterpriseInvitationCredentialView";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  buildEnterpriseDeviceRevocationQueue,
  enterpriseSessionSecuritySummary,
  type EnterpriseSessionRiskLevel
} from "@/features/enterprise/enterpriseSessionSecurityPolicy";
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

type AccessOperationType = "complete_access_review" | "revoke_invitation" | "revoke_session";
type RouteParamValue = string | string[] | undefined;

interface AccessOperationReview {
  completionNote?: string;
  confirmLabel: string;
  details: string[];
  reviewId?: string;
  resolvedFindingIds?: string[];
  targetId?: string;
  title: string;
  type: AccessOperationType;
}

interface FailedAccessAction {
  label: string;
  retry: () => void;
}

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

function sessionRiskTone(level: EnterpriseSessionRiskLevel) {
  if (level === "critical") {
    return "danger" as const;
  }

  if (level === "high" || level === "medium") {
    return "warning" as const;
  }

  return "success" as const;
}

function firstRouteParam(value: RouteParamValue) {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === "string" ? candidate.trim() : "";
}

function safeRouteEvidence(value: RouteParamValue) {
  const trimmed = firstRouteParam(value).slice(0, 80);
  return /^[A-Za-z0-9_.:-]+$/.test(trimmed) ? trimmed : "";
}

export function AccessControlScreen() {
  const params = useLocalSearchParams();
  const {
    snapshot,
    auditLog,
    createInvitation,
    revokeInvitation,
    acceptInvitation,
    createDemoSession,
    createAccessReview,
    completeAccessReview,
    createReportExport,
    updateRolePermissions,
    updateUserRoles,
    revokeSession,
    requestSessionPolicyExceptionApproval,
    reviewSessionPolicyExceptionApproval,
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
  const [pendingReviewAction, setPendingReviewAction] = useState<AccessOperationReview>();
  const [localError, setLocalError] = useState<string>();
  const [failedAction, setFailedAction] = useState<FailedAccessAction>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const [invitationCredential, setInvitationCredential] = useState<
    EnterpriseInvitationCreationResponse["result"]
  >();
  const focusParam = firstRouteParam(params.focus);
  const ssoAccessReviewRequestId = safeRouteEvidence(params.request_id ?? params.requestId);
  const isSsoAccessReviewHandoff = focusParam === "access-review";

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
          "session.policy_exception.requested",
          "session.policy_exception.reviewed",
          "access.review.created",
          "access.review.completed"
        ].includes(entry.action)
      ),
    [auditLog]
  );
  const latestAccessReview = snapshot.accessReviews[0];
  const openAccessFindings = latestAccessReview?.findings.filter((finding) => finding.status === "open") ?? [];
  const criticalAccessFindings = openAccessFindings.filter((finding) => finding.severity === "critical");
  const sessionSecuritySummary = useMemo(
    () =>
      enterpriseSessionSecuritySummary(
        snapshot.sessions,
        undefined,
        snapshot.sessionPolicyExceptionApprovals
      ),
    [snapshot.sessions, snapshot.sessionPolicyExceptionApprovals]
  );
  const deviceRevocationQueue = useMemo(
    () =>
      buildEnterpriseDeviceRevocationQueue(
        snapshot.sessions,
        undefined,
        snapshot.sessionPolicyExceptionApprovals
      ),
    [snapshot.sessions, snapshot.sessionPolicyExceptionApprovals]
  );
  const sessionPolicyApprovalsBySessionId = useMemo(
    () =>
      new Map(
        snapshot.sessionPolicyExceptionApprovals
          .filter((approval) => approval.status === "pending" || approval.status === "approved")
          .map((approval) => [approval.sessionId, approval])
      ),
    [snapshot.sessionPolicyExceptionApprovals]
  );
  const stagedOperationLabel = pendingReviewAction?.title ?? "No high-impact operation is staged.";

  async function runAccessMutation(label: string, action: () => Promise<string>) {
    setLocalError(undefined);
    setSuccessMessage(undefined);
    setFailedAction(undefined);

    try {
      const nextSuccessMessage = await action();
      setSuccessMessage(nextSuccessMessage);
    } catch (error) {
      setLocalError(errorText(error));
      setFailedAction({
        label,
        retry: () => {
          void runAccessMutation(label, action);
        }
      });
    }
  }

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

    await runAccessMutation("Save role permissions", async () => {
      await updateRolePermissions({
        role: selectedRoleItem.role,
        permissions: selectedPermissions
      });
      setPermissionDraft(undefined);
      return `${selectedRoleItem.label} permissions were saved.`;
    });
  }

  async function saveAccountRoles() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    if (!selectedAccountRoles.length) {
      setLocalError("Choose at least one staff role.");
      return;
    }

    await runAccessMutation("Save staff roles", async () => {
      await updateUserRoles({
        userId: selectedAccount.id,
        roles: selectedAccountRoles
      });
      setRoleDraft(undefined);
      return `${selectedAccount.name} roles were saved.`;
    });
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

    await runAccessMutation("Create invitation", async () => {
      const credential = await createInvitation({
        email: inviteEmail,
        name: inviteName.trim() || undefined,
        roles: inviteRoles,
        organizationUnitId: selectedInviteOrganizationUnitId,
        expiresInDays: 7
      });
      setInvitationCredential(credential);
      setInviteEmail(`staff.${Date.now()}@northview.edu`);
      return "Invitation was created. Its acceptance code is shown once in this screen session.";
    });
  }

  async function accept(invitation: EnterpriseInvitation) {
    setLocalError(undefined);
    setSuccessMessage(undefined);
    const acceptanceCode = enterpriseInvitationAcceptanceCodeForView({
      credential: invitationCredential,
      invitation
    });

    if (!acceptanceCode) {
      setLocalError(
        "The one-time acceptance code is not available in this screen session. Create a new invitation instead of using snapshot credential material."
      );
      return;
    }

    await runAccessMutation("Accept invitation", async () => {
      await acceptInvitation({
        invitationId: invitation.id,
        acceptanceCode,
        deviceName: "Accepted from Access Control"
      });
      setInvitationCredential(undefined);
      return "Invitation was accepted and a session was created.";
    });
  }

  function requestRevokeInvite(invitation: EnterpriseInvitation) {
    setLocalError(undefined);
    setSuccessMessage(undefined);
    setPendingReviewAction({
      confirmLabel: "Confirm revoke",
      details: [
        `Recipient: ${invitation.name || invitation.email}`,
        `Roles: ${invitation.roles.map(formatRole).join(", ")}`,
        "Pending invitation access will be invalidated and audited."
      ],
      targetId: invitation.id,
      title: "Revoke pending invitation",
      type: "revoke_invitation"
    });
  }

  async function createSession() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    await runAccessMutation("Create demo session", async () => {
      await createDemoSession({
        userId: selectedAccount.id,
        deviceName: "Access Control demo browser"
      });
      return "Demo session was created.";
    });
  }

  async function startAccessReview() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    await runAccessMutation("Create access review", async () => {
      const result = await createAccessReview();
      return `Access review opened with ${result.review.findings.length} finding(s).`;
    });
  }

  async function exportAccessReviewEvidence() {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    await runAccessMutation("Export access review evidence", async () => {
      await createReportExport({
        reportType: "access_review_evidence",
        format: "json"
      });
      return "Access review evidence export was created with session risk, device trust, and re-auth policy evidence.";
    });
  }

  async function requestPolicyExceptionApproval(sessionId: string, userName: string) {
    await runAccessMutation("Request Policy Exception Approval", async () => {
      await requestSessionPolicyExceptionApproval({
        sessionId,
        reviewerNote: `Security owner review requested for ${userName}.`
      });
      return "Session policy exception approval was queued with review task, notification, and audit evidence.";
    });
  }

  async function reviewPolicyExceptionApproval(
    approvalId: string,
    status: "approved" | "rejected",
    userName: string
  ) {
    await runAccessMutation("Review Policy Exception Approval", async () => {
      await reviewSessionPolicyExceptionApproval({
        id: approvalId,
        status,
        reviewerNote:
          status === "approved"
            ? `Approved managed-device exception for ${userName}.`
            : `Rejected device exception for ${userName}; revoke or require attestation.`
      });
      return `Session policy exception approval was ${status} with operational evidence.`;
    });
  }

  function requestCompleteAccessReview() {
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

    setPendingReviewAction({
      completionNote: accessReviewNote,
      confirmLabel: "Confirm completion",
      details: [
        `${openAccessFindings.length} open finding(s) will be marked resolved.`,
        `${criticalAccessFindings.length} critical finding(s) are included in the attestation.`,
        "Backend completion still fails closed if critical findings are not resolved."
      ],
      resolvedFindingIds: latestAccessReview.findings.map((finding) => finding.id),
      reviewId: latestAccessReview.id,
      title: "Complete access review attestation",
      type: "complete_access_review"
    });
  }

  function requestRevokeSession(session: EnterpriseSession) {
    setLocalError(undefined);
    setSuccessMessage(undefined);

    setPendingReviewAction({
      confirmLabel: "Confirm revoke",
      details: [
        `User: ${session.userName}`,
        `Device: ${session.deviceName}`,
        `Last seen: ${new Date(session.lastSeenAt).toLocaleString()}`
      ],
      targetId: session.id,
      title: "Revoke active session",
      type: "revoke_session"
    });
  }

  async function confirmPendingReviewAction() {
    const action = pendingReviewAction;

    if (!action) {
      return;
    }

    setPendingReviewAction(undefined);

    if (action.type === "complete_access_review" && action.reviewId && action.completionNote) {
      await runAccessMutation("Complete access review", async () => {
        const result = await completeAccessReview({
          id: action.reviewId as string,
          completionNote: action.completionNote as string,
          resolvedFindingIds: action.resolvedFindingIds ?? []
        });
        return `Access review completed with ${result.review.resolvedFindingCount ?? 0} resolved finding(s).`;
      });
      return;
    }

    if (action.type === "revoke_invitation" && action.targetId) {
      await runAccessMutation("Revoke invitation", async () => {
        await revokeInvitation(action.targetId as string);
        if (invitationCredential?.invitation.id === action.targetId) {
          setInvitationCredential(undefined);
        }
        return "Invitation was revoked.";
      });
      return;
    }

    if (action.type === "revoke_session" && action.targetId) {
      await runAccessMutation("Revoke session", async () => {
        await revokeSession(action.targetId as string);
        return "Session was revoked.";
      });
    }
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

      {isSsoAccessReviewHandoff ? (
        <View accessibilityRole="summary" style={styles.ssoHandoffPanel}>
          <View style={styles.panelHeader}>
            <View style={styles.guardTitleRow}>
              <ClipboardCheck size={18} color={colors.primaryDark} />
              <Text style={styles.panelTitle}>SSO account access review handoff</Text>
            </View>
            <StatusPill label="IdP gated" tone="warning" />
          </View>
          <Text style={styles.body}>
            Review account assignment, privileged roles, active sessions, and open findings before issuing a production tenant session.
          </Text>
          <Text style={styles.handoffEvidence}>
            {ssoAccessReviewRequestId ? `Request ${ssoAccessReviewRequestId}` : "Request evidence pending"}
          </Text>
        </View>
      ) : null}

      <View accessibilityRole="summary" style={styles.reviewGuardPanel}>
        <View style={styles.panelHeader}>
          <View style={styles.guardTitleRow}>
            <AlertTriangle size={18} color={pendingReviewAction ? colors.danger : colors.textMuted} />
            <Text style={styles.panelTitle}>Security Action Review</Text>
          </View>
          <StatusPill label={pendingReviewAction ? "review required" : "clear"} tone={pendingReviewAction ? "danger" : "success"} />
        </View>
        <Text style={styles.body}>{stagedOperationLabel}</Text>
        {pendingReviewAction ? (
          <View accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.pendingActionBox}>
            {pendingReviewAction.details.map((detail) => (
              <Text key={detail} style={styles.pendingActionText}>
                {detail}
              </Text>
            ))}
            <View style={styles.buttonRow}>
              <PrimaryButton
                label="Cancel"
                variant="secondary"
                disabled={isSaving}
                onPress={() => setPendingReviewAction(undefined)}
                style={styles.flexButton}
              />
              <PrimaryButton
                label={isSaving ? "Confirming..." : pendingReviewAction.confirmLabel}
                variant="danger"
                disabled={isSaving}
                onPress={() => void confirmPendingReviewAction()}
                style={styles.flexButton}
              />
            </View>
          </View>
        ) : null}
      </View>

      {localError ? (
        <View accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.errorBox}>
          <Text style={styles.errorText}>{localError}</Text>
          {failedAction ? (
            <PrimaryButton
              label={isSaving ? "Retrying..." : "Retry Last Action"}
              variant="secondary"
              disabled={isSaving}
              onPress={failedAction.retry}
              icon={<RotateCcw size={16} color={colors.text} />}
              style={styles.retryButton}
            />
          ) : null}
        </View>
      ) : null}
      {successMessage ? (
        <View accessibilityLiveRegion="polite" accessibilityRole="summary" style={styles.successBox}>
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
            accessibilityLabel="Invitation staff name"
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
            accessibilityLabel="Invitation staff email"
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

        {invitationCredential ? (
          <View accessibilityRole="summary" style={styles.roleSummary}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>One-time invitation acceptance code</Text>
              <Text selectable style={styles.rowMeta}>
                {invitationCredential.acceptanceCode}
              </Text>
              <Text style={styles.rowMeta}>
                {invitationCredential.invitation.email} — keep this code out of logs and evidence. It disappears after accept, revoke, or leaving this screen.
              </Text>
            </View>
            <StatusPill label="session only" tone="warning" />
          </View>
        ) : null}

        {snapshot.invitations.map((invitation) => {
          const acceptanceCode = enterpriseInvitationAcceptanceCodeForView({
            credential: invitationCredential,
            invitation
          });

          return (
            <View key={invitation.id} style={styles.invitationRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{invitation.name || invitation.email}</Text>
                <Text style={styles.rowMeta}>
                  {invitation.email} - {invitation.roles.map(formatRole).join(", ")}
                </Text>
                <Text style={styles.rowMeta}>
                  {acceptanceCode ? "One-time code available in this screen session" : "Acceptance code unavailable"} - expires {new Date(invitation.expiresAt).toLocaleDateString()}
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
                  disabled={isSaving || invitation.status !== "pending" || !acceptanceCode}
                  onPress={() => void accept(invitation)}
                  style={styles.compactButton}
                />
                <PrimaryButton
                  label="Review Revoke"
                  variant="danger"
                  disabled={isSaving || invitation.status !== "pending"}
                  onPress={() => requestRevokeInvite(invitation)}
                  style={styles.compactButton}
                />
              </View>
            </View>
          );
        })}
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

        <View style={styles.sessionPolicyPanel}>
          <View style={styles.panelHeader}>
            <Text style={styles.rowTitle}>Device Trust & Re-auth Policy</Text>
            <StatusPill
              label={sessionSecuritySummary.untrustedDevices || sessionSecuritySummary.reauthDue ? "review required" : "attested"}
              tone={sessionSecuritySummary.untrustedDevices || sessionSecuritySummary.reauthDue ? "warning" : "success"}
            />
          </View>
          <Text style={styles.rowMeta}>
            {sessionSecuritySummary.deviceTrustAttested} of {sessionSecuritySummary.active} active session(s) have device trust evidence; {sessionSecuritySummary.reauthDue} session(s) are due for IdP re-authentication.
          </Text>
          <Text style={styles.rowMeta}>
            Access review evidence export includes privileged accounts, findings, device trust posture, re-auth policy posture, and related report export handoff records.
          </Text>
        </View>

        <View style={styles.sessionRiskPanel}>
          <View style={styles.panelHeader}>
            <Text style={styles.rowTitle}>Session Risk & Device Revocation Queue</Text>
            <StatusPill
              label={`${sessionSecuritySummary.revocationQueue} queued`}
              tone={sessionSecuritySummary.revocationQueue ? "danger" : "success"}
            />
          </View>
          <Text style={styles.rowMeta}>
            IdP policy exception review: {sessionSecuritySummary.idpPolicyExceptions} device trust exception(s) require security owner review before attestation. {sessionSecuritySummary.policyExceptionsPending} pending approval(s), {sessionSecuritySummary.policyExceptionsApproved} approved exception(s), {sessionSecuritySummary.policyExceptionsExpired} expired exception(s).
          </Text>
          <Text style={styles.rowMeta}>
            Policy exception approval workflow creates review tasks, security notifications, audit entries, and PostgreSQL operational evidence before an exception can be approved.
          </Text>
          {deviceRevocationQueue.slice(0, 4).map((item) => {
            const session = snapshot.sessions.find((candidate) => candidate.id === item.sessionId);
            const policyApproval = sessionPolicyApprovalsBySessionId.get(item.sessionId);
            const canRequestPolicyApproval =
              Boolean(session) &&
              item.idpPolicyException &&
              item.reasonCodes.includes("untrusted_device") &&
              !item.reasonCodes.includes("expired_session");

            return (
              <View key={item.sessionId} style={styles.sessionRiskRow}>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>
                    {item.userName} - risk {item.riskScore}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {item.reasonCodes.join(", ")} - {item.recommendedAction}
                  </Text>
                </View>
                <View style={styles.sessionRiskActions}>
                  <StatusPill label={item.riskLevel} tone={sessionRiskTone(item.riskLevel)} />
                  {item.policyExceptionExpired ? (
                    <StatusPill label="exception expired" tone="danger" />
                  ) : null}
                  {policyApproval ? (
                    <>
                      <StatusPill label={`exception ${policyApproval.status}`} tone={policyApproval.status === "approved" ? "success" : "warning"} />
                      {policyApproval.status === "pending" ? (
                        <>
                          <PrimaryButton
                            accessibilityLabel={`Approve session policy exception for ${item.userName}`}
                            label="Approve"
                            variant="secondary"
                            disabled={isSaving}
                            onPress={() => void reviewPolicyExceptionApproval(policyApproval.id, "approved", item.userName)}
                            style={styles.riskButton}
                          />
                          <PrimaryButton
                            accessibilityLabel={`Reject session policy exception for ${item.userName}`}
                            label="Reject"
                            variant="danger"
                            disabled={isSaving}
                            onPress={() => void reviewPolicyExceptionApproval(policyApproval.id, "rejected", item.userName)}
                            style={styles.riskButton}
                          />
                        </>
                      ) : null}
                    </>
                  ) : (
                    canRequestPolicyApproval ? (
                      <PrimaryButton
                        accessibilityLabel={`Request policy exception approval for ${item.userName}`}
                        label="Request Approval"
                        variant="secondary"
                        disabled={isSaving}
                        onPress={() => void requestPolicyExceptionApproval(item.sessionId, item.userName)}
                        style={styles.riskButton}
                      />
                    ) : null
                  )}
                  <PrimaryButton
                    accessibilityLabel={`Review device revoke for ${item.userName}`}
                    label="Review Revoke"
                    variant="danger"
                    disabled={isSaving || !session}
                    onPress={() => session && requestRevokeSession(session)}
                    style={styles.riskButton}
                  />
                </View>
              </View>
            );
          })}
          {deviceRevocationQueue.length ? null : (
            <Text style={styles.body}>No session risk exceptions are queued.</Text>
          )}
          {snapshot.sessionPolicyExceptionApprovals.slice(0, 3).map((approval) => (
            <View key={approval.id} style={styles.sessionRiskRow}>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>
                  Policy exception approval - {approval.userName}
                </Text>
                <Text style={styles.rowMeta}>
                  {approval.status} - risk {approval.riskScore}; due {new Date(approval.reviewDueAt).toLocaleDateString()}{approval.exceptionExpiresAt ? `; expires ${new Date(approval.exceptionExpiresAt).toLocaleDateString()}` : ""}.
                </Text>
                <Text style={styles.rowMeta}>
                  {approval.privilegedSession ? "Privileged anomaly" : "Session anomaly"} - mobile recovery {approval.mobileRecoveryRequired ? "required" : "not required"}; TTL {approval.exceptionTtlHours}h.
                </Text>
              </View>
              <StatusPill
                label={approval.status}
                tone={approval.status === "approved" ? "success" : approval.status === "rejected" ? "danger" : "warning"}
              />
            </View>
          ))}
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
              accessibilityLabel="Access review completion note"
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
            label={isSaving ? "Completing..." : "Review Completion"}
            variant="secondary"
            disabled={isSaving || !latestAccessReview || latestAccessReview.status !== "open"}
            onPress={requestCompleteAccessReview}
            style={styles.flexButton}
          />
          <PrimaryButton
            label={isSaving ? "Exporting..." : "Export Access Review Evidence"}
            variant="secondary"
            disabled={isSaving}
            onPress={() => void exportAccessReviewEvidence()}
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
                  label={status === "active" ? "Review Revoke" : "Revoked"}
                  variant="secondary"
                  disabled={isSaving || status !== "active"}
                  onPress={() => requestRevokeSession(session)}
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
  reviewGuardPanel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  ssoHandoffPanel: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 8,
    backgroundColor: colors.primarySoft,
    padding: spacing.md
  },
  handoffEvidence: {
    ...typography.caption,
    color: colors.primaryDark
  },
  guardTitleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  pendingActionBox: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: "#ffcbc5",
    borderRadius: 8,
    backgroundColor: colors.dangerSoft,
    padding: spacing.md
  },
  pendingActionText: {
    ...typography.caption,
    color: colors.text
  },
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
  sessionPolicyPanel: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  sessionRiskPanel: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  sessionRiskRow: {
    minHeight: 76,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  sessionRiskActions: {
    width: 168,
    gap: spacing.sm,
    alignItems: "stretch"
  },
  riskButton: {
    minHeight: 38,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm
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
  errorBox: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: "#ffcbc5",
    borderRadius: 8,
    backgroundColor: colors.dangerSoft,
    padding: spacing.md
  },
  retryButton: {
    alignSelf: "flex-start",
    minHeight: 38,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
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
