import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth, useOrganization, useOrganizationList } from "@clerk/expo";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  KeyRound,
  ShieldCheck
} from "lucide-react-native";
import {
  CLERK_PUBLISHABLE_KEY,
  CLERK_SESSION_JWT_TEMPLATE,
  ENTERPRISE_SSO_HANDOFF_URL
} from "@/config/appConfig";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { exchangeEnterpriseSsoCallbackSession } from "@/features/enterprise/enterpriseApiAuth";
import {
  buildEnterpriseClerkSsoExchangeInput,
  buildEnterpriseSsoCallbackExchangeInput,
  buildEnterpriseSsoCallbackState,
  resolveEnterpriseClerkOrganizationActivation,
  sanitizeEnterpriseSsoCallbackUrl,
  type EnterpriseClerkOrganizationMembershipInput,
  type EnterpriseSsoCallbackExchangeInput
} from "@/features/enterprise/enterpriseSsoCallbackState";
import { tenantAccountSelectionFromSnapshot } from "@/features/enterprise/enterpriseTenantAccountPersistence";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

function scrubSsoCallbackUrl() {
  if (typeof window === "undefined" || !window.history?.replaceState) {
    return;
  }

  try {
    window.history.replaceState(null, "", sanitizeEnterpriseSsoCallbackUrl(window.location.href));
  } catch {
    // Best-effort browser history cleanup only.
  }
}

function shouldDisableClerkSsoCallbackForQa() {
  const globalFlags = globalThis as typeof globalThis & {
    __DIGENTRA_DISABLE_CLERK_PROVIDER?: boolean;
  };

  return (
    globalFlags.__DIGENTRA_DISABLE_CLERK_PROVIDER === true ||
    process.env.EXPO_PUBLIC_DISABLE_CLERK_PROVIDER === "true"
  );
}

type CallbackExchangeStatus = "idle" | "exchanging" | "succeeded" | "failed";
type ClerkSsoCallbackAuth = {
  getToken?: (options?: { template?: string }) => Promise<string | null>;
  isLoaded: boolean;
  isSignedIn: boolean;
};
type ClerkSsoCallbackOrganization = {
  activeOrganizationId?: string | null;
  isLoaded: boolean;
  memberships: EnterpriseClerkOrganizationMembershipInput[];
  setActiveOrganization?: (organizationId: string) => Promise<unknown>;
};

function routeParamsSignature(params: Record<string, string | string[] | undefined>) {
  const entries = Object.entries(params).map(
    ([key, value]): [string, string | string[]] => [
      key,
      Array.isArray(value) ? [...value].sort() : value ?? ""
    ]
  );

  return JSON.stringify(entries.sort((left, right) => left[0].localeCompare(right[0])));
}

function SsoCallbackScreenContent({
  clerkAuth,
  clerkOrganization
}: {
  clerkAuth?: ClerkSsoCallbackAuth;
  clerkOrganization?: ClerkSsoCallbackOrganization;
}) {
  const params = useLocalSearchParams();
  const { selectTenantAccount, snapshot } = useEnterpriseStore();
  const [persisted, setPersisted] = useState(false);
  const [exchangeStatus, setExchangeStatus] = useState<CallbackExchangeStatus>("idle");
  const [exchangeError, setExchangeError] = useState("");
  const [clerkExchangeInput, setClerkExchangeInput] = useState<
    EnterpriseSsoCallbackExchangeInput | undefined
  >();
  const lastExchangeKeyRef = useRef("");
  const callbackParamsSignature = routeParamsSignature(params);
  const callbackParams = useMemo(
    () =>
      Object.fromEntries(JSON.parse(callbackParamsSignature)) as Record<
        string,
        string | string[] | undefined
      >,
    [callbackParamsSignature]
  );
  const callbackState = useMemo(
    () => buildEnterpriseSsoCallbackState(callbackParams, snapshot),
    [callbackParams, snapshot]
  );
  const callbackExchangeInput = useMemo(
    () => buildEnterpriseSsoCallbackExchangeInput(callbackParams, callbackState),
    [callbackParams, callbackState]
  );
  const effectiveExchangeInput = callbackExchangeInput ?? clerkExchangeInput;
  const hasClerkAuth = Boolean(clerkAuth);
  const clerkGetToken = clerkAuth?.getToken;
  const clerkIsLoaded = clerkAuth?.isLoaded ?? false;
  const clerkIsSignedIn = clerkAuth?.isSignedIn ?? false;
  const callbackFailed = callbackState.status === "failed";
  const exchangeFailed = exchangeStatus === "failed";
  const exchangeSucceeded = exchangeStatus === "succeeded";
  const exchangeRunning = exchangeStatus === "exchanging";
  const canContinueToWorkspace = exchangeSucceeded;
  const Icon = callbackFailed || exchangeFailed
    ? AlertTriangle
    : exchangeSucceeded
      ? CheckCircle2
      : KeyRound;
  const callbackStatusLabel = callbackFailed
    ? "Action required"
    : exchangeSucceeded
      ? "Exchange complete"
      : exchangeRunning
        ? "Exchanging"
        : exchangeFailed
          ? "Exchange failed"
          : "Exchange required";
  const callbackStatusTone = callbackFailed || exchangeFailed
    ? "danger"
    : exchangeSucceeded
      ? "success"
      : "warning";
  const callbackTitle = exchangeSucceeded
    ? "Production SSO Callback Complete"
    : exchangeRunning
      ? "Production SSO Callback Exchanging"
      : exchangeFailed
        ? "Production SSO Callback Exchange Failed"
        : callbackState.title;
  const callbackMessage = exchangeSucceeded
    ? "Backend session exchange completed. Signed enterprise session is active for this workspace."
      : exchangeRunning
        ? "Completing backend session exchange before workspace access."
      : exchangeFailed
        ? exchangeError
        : !callbackExchangeInput && clerkIsLoaded && !clerkIsSignedIn
          ? "Complete Clerk sign-in before the backend can issue this workspace session."
        : callbackState.message;
  const RecoveryIcon =
    callbackState.recoveryKind === "access_review" ? ClipboardCheck : KeyRound;

  useEffect(() => {
    let cancelled = false;

    async function resolveClerkSessionToken() {
      if (
        callbackExchangeInput ||
        callbackFailed ||
        callbackState.status !== "pending" ||
        !callbackState.tenantId ||
        !hasClerkAuth
      ) {
        setClerkExchangeInput(undefined);
        return;
      }

      if (!clerkIsLoaded) {
        return;
      }

      if (!clerkIsSignedIn || !clerkGetToken) {
        setClerkExchangeInput(undefined);
        return;
      }

      try {
        if (!clerkOrganization?.isLoaded) {
          return;
        }

        const organizationResolution = resolveEnterpriseClerkOrganizationActivation({
          activeOrganizationId: clerkOrganization.activeOrganizationId,
          memberships: clerkOrganization.memberships,
          tenantId: callbackState.tenantId
        });

        if (organizationResolution.status === "missing_membership") {
          setClerkExchangeInput(undefined);
          setExchangeError(
            "This Clerk account is not assigned to the requested tenant organization. Ask an administrator to add the account to the school organization before retrying SSO."
          );
          setExchangeStatus("failed");
          return;
        }

        if (organizationResolution.status === "activate") {
          if (!clerkOrganization.setActiveOrganization) {
            setClerkExchangeInput(undefined);
            setExchangeError(
              "Clerk organization activation is unavailable for this session. Retry sign-in or contact an administrator."
            );
            setExchangeStatus("failed");
            return;
          }

          await clerkOrganization.setActiveOrganization(organizationResolution.organizationId);
          return;
        }

        const idToken = await clerkGetToken({
          template: CLERK_SESSION_JWT_TEMPLATE
        });

        if (cancelled) {
          return;
        }

        setClerkExchangeInput(
          buildEnterpriseClerkSsoExchangeInput({
            callbackState,
            idToken
          })
        );
      } catch {
        if (!cancelled) {
          setClerkExchangeInput(undefined);
          setExchangeError(
            "Clerk session token could not be prepared for backend exchange."
          );
          setExchangeStatus("failed");
        }
      }
    }

    void resolveClerkSessionToken();

    return () => {
      cancelled = true;
    };
  }, [
    callbackExchangeInput,
    callbackFailed,
    callbackState,
    hasClerkAuth,
    clerkGetToken,
    clerkOrganization,
    clerkIsLoaded,
    clerkIsSignedIn
  ]);

  useEffect(() => {
    let cancelled = false;

    async function exchangeCallbackState() {
      scrubSsoCallbackUrl();

      if (!effectiveExchangeInput) {
        if (!cancelled) {
          setPersisted(false);
          setExchangeStatus((currentStatus) =>
            currentStatus === "failed" ? currentStatus : "idle"
          );
        }
        return;
      }

      const persistKey = [
        effectiveExchangeInput.tenantId,
        effectiveExchangeInput.requestId,
        effectiveExchangeInput.idToken ? "jwt" : "claims",
        effectiveExchangeInput.email ?? "",
        effectiveExchangeInput.idToken?.length ?? 0
      ].join(":");

      if (lastExchangeKeyRef.current === persistKey) {
        return;
      }

      lastExchangeKeyRef.current = persistKey;

      if (!cancelled) {
        setExchangeError("");
        setExchangeStatus("exchanging");
        setPersisted(false);
      }

      try {
        const auth = await exchangeEnterpriseSsoCallbackSession(effectiveExchangeInput);
        const selection = tenantAccountSelectionFromSnapshot(auth.snapshot, "callback");
        await selectTenantAccount(selection, { hydrateAfterSelect: false });

        if (!cancelled) {
          setPersisted(true);
          setExchangeStatus("succeeded");
        }
      } catch {
        lastExchangeKeyRef.current = "";

        if (!cancelled) {
          setPersisted(false);
          setExchangeError(
            "Backend SSO session exchange failed. Retry the IdP handoff or contact an administrator."
          );
          setExchangeStatus("failed");
        }
      }
    }

    void exchangeCallbackState();

    return () => {
      cancelled = true;
    };
  }, [effectiveExchangeInput, selectTenantAccount]);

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
        <Text style={styles.title}>{callbackTitle}</Text>
        <Text style={styles.subtitle}>{callbackMessage}</Text>
      </View>

      <View style={[
        styles.panel,
        callbackFailed || exchangeFailed ? styles.errorPanel : styles.successPanel
      ]}>
        <View style={styles.panelHeader}>
          <Icon
            size={22}
            color={
              callbackFailed || exchangeFailed
                ? colors.danger
                : exchangeSucceeded
                  ? colors.success
                  : colors.primaryDark
            }
          />
          <StatusPill
            label={callbackStatusLabel}
            tone={callbackStatusTone}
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
            <Text style={styles.detailValue}>{snapshot.user.id}</Text>
            <Text style={styles.detailHint}>Backend session subject</Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Request</Text>
            <Text style={styles.detailValue}>{callbackState.requestId ?? "not provided"}</Text>
            <Text style={styles.detailHint}>
              {persisted ? "Backend exchange complete" : exchangeRunning ? "Exchanging" : "Validating"}
            </Text>
          </View>
          <View style={styles.detailItem}>
            <Text style={styles.detailLabel}>Session</Text>
            <Text style={styles.detailValue}>
              {exchangeSucceeded
                ? "Backend session active"
                : exchangeRunning
                  ? "Backend exchange running"
                  : exchangeFailed
                    ? "Exchange failed"
                    : "Exchange required"}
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
          disabled={!canContinueToWorkspace}
          onPress={() => router.replace("/workspace" as never)}
          style={[
            styles.primaryButton,
            !canContinueToWorkspace && styles.disabledButton
          ]}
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

function ClerkSsoCallbackScreen() {
  const auth = useAuth();
  const organization = useOrganization();
  const organizationList = useOrganizationList({
    userMemberships: {
      pageSize: 20
    }
  });

  return (
    <SsoCallbackScreenContent
      clerkAuth={{
        getToken: auth.getToken,
        isLoaded: auth.isLoaded,
        isSignedIn: Boolean(auth.isSignedIn)
      }}
      clerkOrganization={{
        activeOrganizationId: organization.organization?.id ?? null,
        isLoaded:
          Boolean(organization.isLoaded) &&
          Boolean(organizationList.isLoaded) &&
          !organizationList.userMemberships.isLoading,
        memberships: organizationList.userMemberships.data ?? [],
        setActiveOrganization: organizationList.setActive
          ? (organizationId) => organizationList.setActive?.({ organization: organizationId })
          : undefined
      }}
    />
  );
}

export function SsoCallbackScreen() {
  return CLERK_PUBLISHABLE_KEY && !shouldDisableClerkSsoCallbackForQa()
    ? <ClerkSsoCallbackScreen />
    : <SsoCallbackScreenContent />;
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
