import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { ExternalLink, RefreshCw } from "lucide-react-native";
import { ENTERPRISE_SSO_HANDOFF_URL } from "@/config/appConfig";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

export function EnterpriseStatusBanner() {
  const { error, isHydrating, isSaving, hydrate, clearError, snapshot } = useEnterpriseStore();
  const isSsoHandoff =
    Boolean(error) &&
    /(sso|single sign-on|session.*expired|session.*missing|session.*required)/i.test(error ?? "");
  const title = error
    ? isSsoHandoff
      ? "Production SSO Handoff Required"
      : "Enterprise Sync Issue"
    : "Syncing Workspace";
  const actionLabel = isSsoHandoff && ENTERPRISE_SSO_HANDOFF_URL
    ? "Open SSO Handoff"
    : "Retry SSO Session Check";

  if (!error && !isHydrating && !isSaving) {
    return null;
  }

  function retryHydration() {
    clearError();
    void hydrate();
  }

  function openSsoHandoff() {
    if (ENTERPRISE_SSO_HANDOFF_URL) {
      void Linking.openURL(ENTERPRISE_SSO_HANDOFF_URL);
      return;
    }

    retryHydration();
  }

  return (
    <View style={[styles.banner, error ? styles.error : styles.syncing]}>
      <View style={styles.bannerTop}>
        <View style={styles.copy}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>
            {error || "Updating school data, permissions, and review state."}
          </Text>
        </View>
        {error ? (
          <Pressable
            accessibilityLabel="Retry enterprise workspace sync"
            accessibilityRole="button"
            onPress={retryHydration}
            style={styles.iconButton}
          >
            <RefreshCw size={17} color={colors.primaryDark} />
          </Pressable>
        ) : null}
      </View>
      {isSsoHandoff ? (
        <View style={styles.handoffPanel}>
          <View style={styles.handoffCopy}>
            <Text style={styles.handoffTitle}>Production SSO provider handoff</Text>
            <Text style={styles.handoffBody}>
              {snapshot.sso.provider} is {snapshot.sso.status}. Staff SSO is{" "}
              {snapshot.sso.enforcedForStaff ? "Enforced" : "Optional"} for{" "}
              {snapshot.tenant.name} / {snapshot.tenant.primaryDomain}.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={openSsoHandoff}
            style={styles.handoffButton}
          >
            <ExternalLink size={16} color={colors.primaryDark} />
            <Text style={styles.handoffButtonText}>{actionLabel}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: 72,
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.md
  },
  syncing: {
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted
  },
  error: {
    borderColor: colors.dangerSoft,
    backgroundColor: colors.dangerSoft
  },
  bannerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  copy: { flex: 1, gap: 2 },
  title: { ...typography.label, color: colors.text },
  body: { ...typography.caption, color: colors.textMuted },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface
  },
  handoffPanel: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  handoffCopy: {
    flex: 1,
    gap: 2
  },
  handoffTitle: {
    ...typography.label,
    color: colors.primaryDark
  },
  handoffBody: {
    ...typography.caption,
    color: colors.textMuted
  },
  handoffButton: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 8,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.md
  },
  handoffButtonText: {
    ...typography.label,
    color: colors.primaryDark
  }
});
