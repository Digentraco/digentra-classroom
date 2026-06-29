import { PropsWithChildren, useEffect } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { ExternalLink, RefreshCw } from "lucide-react-native";
import { useSegments } from "expo-router";
import {
  ENTERPRISE_SSO_HANDOFF_URL,
  IS_ENTERPRISE_PRODUCTION_BUILD
} from "@/config/appConfig";
import { Screen } from "@/components/Screen";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import {
  enterpriseRouteGateState,
  normalizeEnterpriseRouteName
} from "@/features/enterprise/enterpriseRouteGuard";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

export function EnterpriseRouteGuard({ children }: PropsWithChildren) {
  const segments = useSegments();
  const routeName = normalizeEnterpriseRouteName(segments);
  const {
    clearError,
    error,
    hasHydrated,
    hydrate,
    isHydrating,
    snapshotAuthority
  } = useEnterpriseStore();
  const gate = enterpriseRouteGateState({
    error,
    hasHydrated,
    isHydrating,
    isProductionBuild: IS_ENTERPRISE_PRODUCTION_BUILD,
    routeName,
    snapshotAuthority
  });

  useEffect(() => {
    if (
      gate.protectedRoute &&
      IS_ENTERPRISE_PRODUCTION_BUILD &&
      !hasHydrated &&
      !isHydrating
    ) {
      void hydrate();
    }
  }, [gate.protectedRoute, hasHydrated, hydrate, isHydrating]);

  if (gate.allowRender) {
    return <>{children}</>;
  }

  function retrySessionCheck() {
    clearError();
    void hydrate();
  }

  function openSsoHandoff() {
    if (!ENTERPRISE_SSO_HANDOFF_URL) {
      retrySessionCheck();
      return;
    }

    void Linking.openURL(ENTERPRISE_SSO_HANDOFF_URL);
  }

  const waitingForSession = gate.reason === "session_checking";

  return (
    <Screen contentStyle={styles.content}>
      <View style={styles.panel}>
        <View style={styles.copy}>
          <Text style={styles.eyebrow}>Enterprise Access</Text>
          <Text style={styles.title}>
            {waitingForSession ? "Verifying Session" : "Enterprise Session Required"}
          </Text>
          <Text style={styles.body}>
            {waitingForSession
              ? "Tenant workspace data will load after the signed enterprise session is verified."
              : "Complete SSO before this workspace can render tenant data."}
          </Text>
        </View>
        <View style={styles.actions}>
          <Pressable
            accessibilityLabel="Retry enterprise session verification"
            accessibilityRole="button"
            onPress={retrySessionCheck}
            style={styles.secondaryButton}
          >
            <RefreshCw size={16} color={colors.primaryDark} />
            <Text style={styles.secondaryButtonText}>Retry</Text>
          </Pressable>
          <Pressable
            accessibilityLabel="Open enterprise SSO handoff"
            accessibilityRole="button"
            onPress={openSsoHandoff}
            style={styles.primaryButton}
          >
            <ExternalLink size={16} color="#ffffff" />
            <Text style={styles.primaryButtonText}>Open SSO</Text>
          </Pressable>
        </View>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    minHeight: 360,
    justifyContent: "center"
  },
  panel: {
    gap: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.xl
  },
  copy: {
    gap: spacing.sm
  },
  eyebrow: {
    ...typography.label,
    color: colors.primaryDark
  },
  title: {
    ...typography.h2,
    color: colors.text
  },
  body: {
    ...typography.body,
    color: colors.textMuted
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  primaryButton: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderRadius: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg
  },
  primaryButtonText: {
    ...typography.label,
    color: "#ffffff"
  },
  secondaryButton: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 8,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.lg
  },
  secondaryButtonText: {
    ...typography.label,
    color: colors.primaryDark
  },
  errorText: {
    ...typography.caption,
    color: colors.danger
  }
});
