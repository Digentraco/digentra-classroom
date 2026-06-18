import { useEffect, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  Building2,
  CheckCircle2,
  Database,
  GraduationCap,
  LibraryBig,
  RotateCcw,
  ShieldCheck,
  UserRoundCog
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import {
  tenantAccountSelectionFromSnapshot,
  type EnterpriseTenantAccountSelection
} from "@/features/enterprise/enterpriseTenantAccountPersistence";
import type { AuditLogEntry, WorkspaceMode } from "@/features/enterprise/types";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

const modes: {
  mode: WorkspaceMode;
  title: string;
  description: string;
  route: string;
  icon: typeof UserRoundCog;
}[] = [
  {
    mode: "teacher",
    title: "Teacher Mode",
    description: "Create printable resources, export PDFs, and save history.",
    route: "/create",
    icon: UserRoundCog
  },
  {
    mode: "student",
    title: "Student Mode",
    description: "Open assigned resources and track classroom work.",
    route: "/student",
    icon: GraduationCap
  },
  {
    mode: "school",
    title: "School / Enterprise",
    description: "Manage seats, classes, approvals, analytics, SSO, and LMS.",
    route: "/school",
    icon: Building2
  },
  {
    mode: "creator",
    title: "Creator Mode",
    description: "Build reusable internal templates and school resource sets.",
    route: "/templates",
    icon: LibraryBig
  }
];

function modeTitle(mode: string | undefined) {
  return modes.find((item) => item.mode === mode)?.title ?? mode ?? "Not recorded";
}

function metadataText(
  metadata: AuditLogEntry["metadata"] | undefined,
  key: string
) {
  const value = metadata?.[key];
  return typeof value === "string" ? value : undefined;
}

function formatAuditTime(createdAt: string | undefined) {
  if (!createdAt) {
    return "No switch audit yet";
  }

  const timestamp = new Date(createdAt);
  return Number.isNaN(timestamp.getTime()) ? createdAt : timestamp.toLocaleString();
}

function uniqueTenantAccounts(accounts: EnterpriseTenantAccountSelection[]) {
  const seen = new Set<string>();

  return accounts.filter((account) => {
    if (seen.has(account.tenantId)) {
      return false;
    }

    seen.add(account.tenantId);
    return true;
  });
}

export function WorkspaceScreen() {
  const {
    auditLog,
    clearTenantAccountSelection,
    loadAuditLog,
    snapshot,
    mode,
    selectTenantAccount,
    setMode,
    tenantAccountSelection
  } = useEnterpriseStore();
  useEnterpriseHydration();

  useEffect(() => {
    void loadAuditLog();
  }, [loadAuditLog]);

  const latestModeAudit = useMemo(
    () => auditLog.find((entry) => entry.action === "workspace.mode.updated"),
    [auditLog]
  );
  const previousMode = metadataText(latestModeAudit?.metadata, "previousMode");
  const nextMode =
    metadataText(latestModeAudit?.metadata, "toMode") ||
    metadataText(latestModeAudit?.metadata, "mode") ||
    snapshot.user.mode;
  const tenantLabel =
    metadataText(latestModeAudit?.metadata, "tenantName") || snapshot.tenant.name;
  const tenantId =
    metadataText(latestModeAudit?.metadata, "tenantId") || snapshot.tenant.id;
  const snapshotTenantAccount = useMemo(
    () => tenantAccountSelectionFromSnapshot(snapshot, "snapshot"),
    [snapshot]
  );
  const accountOptions = useMemo(
    () =>
      uniqueTenantAccounts([
        ...(tenantAccountSelection ? [tenantAccountSelection] : []),
        snapshotTenantAccount
      ]),
    [snapshotTenantAccount, tenantAccountSelection]
  );
  const activeTenantAccount = tenantAccountSelection ?? snapshotTenantAccount;

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <ShieldCheck size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Enterprise Workspace</Text>
        <Text style={styles.subtitle}>
          One product surface for teachers, students, schools, and internal resource operations.
        </Text>
        <StatusPill label={snapshot.branding.displayName} tone="success" />
      </View>

      <EnterpriseStatusBanner />

      <View style={styles.accountPanel}>
        <View style={styles.auditHeader}>
          <View style={styles.accountTitleRow}>
            <Database size={18} color={colors.primaryDark} />
            <Text style={styles.auditTitle}>Multi-tenant account picker</Text>
          </View>
          <StatusPill
            label={
              tenantAccountSelection?.tenantId === snapshot.tenant.id
                ? "Persisted account"
                : "Runtime account"
            }
            tone="success"
          />
        </View>
        <View style={styles.auditGrid}>
          {accountOptions.map((account) => {
            const selected = account.tenantId === activeTenantAccount.tenantId;

            return (
              <Pressable
                key={account.tenantId}
                accessibilityLabel={`Select tenant account ${account.tenantName}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => {
                  void selectTenantAccount({
                    ...account,
                    source: "operator",
                    selectedAt: new Date().toISOString()
                  });
                }}
                style={[styles.accountItem, selected && styles.accountItemSelected]}
              >
                <View style={styles.modeTop}>
                  <Text style={[styles.auditValue, selected && styles.selectedText]}>
                    {account.tenantName}
                  </Text>
                  {selected ? <CheckCircle2 size={17} color={colors.success} /> : null}
                </View>
                <Text style={styles.auditHint}>{account.tenantId}</Text>
                <Text style={styles.auditHint}>{account.primaryDomain || "domain pending"}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.accountFooter}>
          <Text style={styles.auditHint}>
            Active API tenant header: {activeTenantAccount.tenantId}
          </Text>
          <Pressable
            accessibilityLabel="Clear persisted tenant account selection"
            accessibilityRole="button"
            onPress={() => {
              void clearTenantAccountSelection();
            }}
            style={styles.clearAccountButton}
          >
            <RotateCcw size={15} color={colors.primaryDark} />
            <Text style={styles.clearAccountText}>Reset</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.modeGrid}>
        {modes.map((item) => {
          const Icon = item.icon;
          const selected = item.mode === mode;
          return (
            <Pressable
              key={item.mode}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                void setMode(item.mode);
                router.push(item.route as never);
              }}
              style={[styles.modeCard, selected && styles.modeCardSelected]}
            >
              <View style={styles.modeTop}>
                <View style={[styles.iconWrap, selected && styles.iconWrapSelected]}>
                  <Icon
                    size={21}
                    color={selected ? colors.primaryDark : colors.textMuted}
                  />
                </View>
                {selected ? <StatusPill label="Active" tone="success" /> : null}
              </View>
              <Text style={[styles.modeTitle, selected && styles.selectedText]}>
                {item.title}
              </Text>
              <Text style={styles.modeDescription}>{item.description}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.auditPanel}>
        <View style={styles.auditHeader}>
          <Text style={styles.auditTitle}>Tenant switch audit trail</Text>
          <StatusPill label={latestModeAudit ? "Audited" : "Pending"} tone="success" />
        </View>
        <View style={styles.auditGrid}>
          <View style={styles.auditItem}>
            <Text style={styles.auditLabel}>Tenant</Text>
            <Text style={styles.auditValue}>{tenantLabel}</Text>
            <Text style={styles.auditHint}>{tenantId}</Text>
          </View>
          <View style={styles.auditItem}>
            <Text style={styles.auditLabel}>Active mode</Text>
            <Text style={styles.auditValue}>{modeTitle(mode)}</Text>
            <Text style={styles.auditHint}>{snapshot.tenant.primaryDomain}</Text>
          </View>
          <View style={styles.auditItem}>
            <Text style={styles.auditLabel}>Last switch</Text>
            <Text style={styles.auditValue}>
              {latestModeAudit
                ? `${modeTitle(previousMode)} to ${modeTitle(nextMode)}`
                : "No switch audit yet"}
            </Text>
            <Text style={styles.auditHint}>{formatAuditTime(latestModeAudit?.createdAt)}</Text>
          </View>
          <View style={styles.auditItem}>
            <Text style={styles.auditLabel}>Request</Text>
            <Text style={styles.auditValue}>{latestModeAudit?.requestId || "local"}</Text>
            <Text style={styles.auditHint}>{latestModeAudit?.entityId || snapshot.user.id}</Text>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.sm
  },
  mark: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  title: {
    ...typography.h1,
    color: colors.text
  },
  subtitle: {
    ...typography.body,
    color: colors.textMuted
  },
  modeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  modeCard: {
    width: "48%",
    minHeight: 176,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  modeCardSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  modeTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm
  },
  iconWrap: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted
  },
  iconWrapSelected: {
    backgroundColor: colors.surface
  },
  modeTitle: {
    ...typography.h3,
    color: colors.text
  },
  selectedText: {
    color: colors.primaryDark
  },
  modeDescription: {
    ...typography.caption,
    color: colors.textMuted
  },
  auditPanel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  accountPanel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  accountTitleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs
  },
  auditHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  auditTitle: {
    ...typography.h3,
    color: colors.text
  },
  auditGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  auditItem: {
    width: "48%",
    minHeight: 86,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  accountItem: {
    width: "48%",
    minHeight: 96,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  accountItemSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  accountFooter: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  clearAccountButton: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.md
  },
  clearAccountText: {
    ...typography.label,
    color: colors.primaryDark
  },
  auditLabel: {
    ...typography.caption,
    color: colors.textMuted
  },
  auditValue: {
    ...typography.label,
    color: colors.text
  },
  auditHint: {
    ...typography.caption,
    color: colors.textSoft
  }
});
