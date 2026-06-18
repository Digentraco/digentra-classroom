import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  KeyRound,
  ShieldCheck
} from "lucide-react-native";
import { ENTERPRISE_SSO_HANDOFF_URL } from "@/config/appConfig";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import {
  persistRuntimeEnterpriseActorId,
  persistRuntimeEnterpriseSessionId,
  persistRuntimeEnterpriseTenantAccountSelection
} from "@/features/enterprise/enterpriseApiRuntime";
import { buildEnterpriseSsoCallbackState } from "@/features/enterprise/enterpriseSsoCallbackState";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

function scrubSsoCallbackUrl() {
  if (typeof window === "undefined" || !window.history?.replaceState) {
    return;
  }

  try {
    const url = new URL(window.location.href);
    [
      "code",
      "error_description",
      "id_token",
      "session_id",
      "sessionId",
      "state",
      "token"
    ].forEach((key) => url.searchParams.delete(key));
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  } catch {
    // Best-effort browser history cleanup only.
  }
}

export function SsoCallbackScreen() {
  const params = useLocalSearchParams();
  const { hydrate, selectTenantAccount, snapshot } = useEnterpriseStore();
  const [persisted, setPersisted] = useState(false);
  const lastPersistedKeyRef = useRef("");
  const callbackState = useMemo(
    () => buildEnterpriseSsoCallbackState(params, snapshot),
    [params, snapshot]
  );
  const Icon = callbackState.status === "failed" ? AlertTriangle : CheckCircle2;
  const RecoveryIcon =
    callbackState.recoveryKind === "access_review" ? ClipboardCheck : KeyRound;

  useEffect(() => {
    let cancelled = false;

    async function persistCallbackState() {
      const persistKey = [
        callbackState.status,
        callbackState.tenantId,
        callbackState.actorId,
        callbackState.sessionId,
        callbackState.requestId
      ].join(":");

      if (lastPersistedKeyRef.current === persistKey) {
        return;
      }

      lastPersistedKeyRef.current = persistKey;

      if (!callbackState.accountSelection) {
        return;
      }

      if (callbackState.sessionId) {
        persistRuntimeEnterpriseSessionId(callbackState.sessionId);
      }

      if (callbackState.actorId) {
        persistRuntimeEnterpriseActorId(callbackState.actorId);
      }

      const selection = await persistRuntimeEnterpriseTenantAccountSelection(
        callbackState.accountSelection
      );

      if (selection) {
        await selectTenantAccount(selection, { hydrateAfterSelect: false });
      }

      if (callbackState.status === "complete") {
        scrubSsoCallbackUrl();
        await hydrate();
      }

      if (!cancelled) {
        setPersisted(Boolean(selection || callbackState.sessionId));
      }
    }

    void persistCallbackState();

    return () => {
      cancelled = true;
    };
  }, [callbackState, hydrate, selectTenantAccount]);

  function retrySsoHandoff() {
    if (ENTERPRISE_SSO_HANDOFF_URL) {
      void Linking.openURL(ENTERPRISE_SSO_HANDOFF_URL);
    }
  }

  function openAccessReviewHandoff() {
    if (callbackState.accessReviewRoute) {
      router.replace(callbackState.accessReviewRoute as never);
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <ShieldCheck size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>{callbackState.title}</Text>
        <Text style={styles.subtitle}>{callbackState.message}</Text>
      </View>

      <View style={[
        styles.panel,
        callbackState.status === "failed" ? styles.errorPanel : styles.successPanel
      ]}>
        <View style={styles.panelHeader}>
          <Icon
            size={22}
            color={callbackState.status === "failed" ? colors.danger : colors.success}
          />
          <StatusPill
            label={callbackState.status === "failed" ? "Action required" : "Callback verified"}
            tone={callbackState.status === "failed" ? "danger" : "success"}
          />
        </View>
        <View style={styles.detailGrid}>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Tenant</Text>
            <Text style={styles.detailValue}>{callbackState.tenantId ?? snapshot.tenant.id}</Text>
            <Text style={styles.detailHint}>{snapshot.tenant.primaryDomain}</Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Actor</Text>
            <Text style={styles.detailValue}>{callbackState.actorId ?? snapshot.user.id}</Text>
            <Text style={styles.detailHint}>Session subject</Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Request</Text>
            <Text style={styles.detailValue}>{callbackState.requestId ?? "not provided"}</Text>
            <Text style={styles.detailHint}>{persisted ? "Persisted" : "Validating"}</Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Session</Text>
            <Text style={styles.detailValue}>
              {callbackState.sessionId ? "Stored" : "Exchange required"}
            </Text>
            <Text style={styles.detailHint}>Opaque session id is never displayed.</Text>
          </View>
        </View>
      </View>

      {callbackState.recoveryKind ? (
        <View
          accessibilityRole="summary"
          style={[
            styles.recoveryPanel,
            callbackState.recoveryKind === "access_review"
              ? styles.accessReviewPanel
              : styles.stepUpPanel
          ]}
        >
          <View style={styles.panelHeader}>
            <View style={styles.recoveryTitleRow}>
              <RecoveryIcon
                size={18}
                color={
                  callbackState.recoveryKind === "access_review"
                    ? colors.primaryDark
                    : "#8a5a00"
                }
              />
              <Text style={styles.recoveryTitle}>{callbackState.recoveryTitle}</Text>
            </View>
            <StatusPill
              label={
                callbackState.recoveryKind === "access_review"
                  ? "admin review"
                  : "step-up required"
              }
              tone={callbackState.recoveryKind === "access_review" ? "warning" : "danger"}
            />
          </View>
          <Text style={styles.recoveryText}>{callbackState.recoveryMessage}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Pressable
          accessibilityLabel="Return to enterprise workspace"
          accessibilityRole="button"
          onPress={() => router.replace("/workspace" as never)}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>Continue to Workspace</Text>
        </Pressable>
        {callbackState.recoveryKind === "access_review" ? (
          <Pressable
            accessibilityLabel="Open SSO account access review"
            accessibilityRole="button"
            disabled={!callbackState.accessReviewRoute}
            onPress={openAccessReviewHandoff}
            style={[
              styles.secondaryButton,
              !callbackState.accessReviewRoute && styles.disabledButton
            ]}
          >
            <ClipboardCheck size={16} color={colors.primaryDark} />
            <Text style={styles.secondaryButtonText}>Open Access Review</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityLabel="Retry production SSO handoff"
          accessibilityRole="button"
          disabled={!ENTERPRISE_SSO_HANDOFF_URL}
          onPress={retrySsoHandoff}
          style={[
            styles.secondaryButton,
            !ENTERPRISE_SSO_HANDOFF_URL && styles.disabledButton
          ]}
        >
          <ExternalLink size={16} color={colors.primaryDark} />
          <Text style={styles.secondaryButtonText}>Retry SSO Handoff</Text>
        </Pressable>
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
  panel: {
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  successPanel: {
    borderColor: colors.border
  },
  errorPanel: {
    borderColor: colors.dangerSoft
  },
  recoveryPanel: {
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.md
  },
  accessReviewPanel: {
    borderColor: colors.borderStrong,
    backgroundColor: colors.primarySoft
  },
  stepUpPanel: {
    borderColor: "#f0cf8a",
    backgroundColor: colors.amberSoft
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  detailGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  detailItem: {
    width: "48%",
    minHeight: 88,
    gap: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.md
  },
  detailLabel: {
    ...typography.caption,
    color: colors.textMuted
  },
  detailValue: {
    ...typography.label,
    color: colors.text
  },
  detailHint: {
    ...typography.caption,
    color: colors.textSoft
  },
  recoveryTitleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  recoveryTitle: {
    ...typography.label,
    color: colors.text
  },
  recoveryText: {
    ...typography.body,
    color: colors.textMuted
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  primaryButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg
  },
  primaryButtonText: {
    ...typography.label,
    color: colors.surface
  },
  secondaryButton: {
    minHeight: 44,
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
  disabledButton: {
    opacity: 0.6
  }
});
