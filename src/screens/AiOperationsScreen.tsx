import { useCallback, useEffect, useMemo, useState } from "react";
import { Linking, StyleSheet, Text, TextInput, View } from "react-native";
import {
  Archive,
  Bot,
  Boxes,
  BrainCircuit,
  ClipboardCheck,
  ExternalLink,
  Image,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import {
  createEnterpriseAiMediaAssetAccess,
  deleteEnterpriseAiMediaAsset,
  dispatchEnterpriseAiOutbox,
  getEnterpriseAiBudgetSummary,
  listEnterpriseAiJobs,
  listEnterpriseAiMediaAssets,
  listEnterpriseAiModelConfigs,
  listEnterpriseAiOperationsEvidence,
  listEnterpriseAiOutboxEvents,
  listEnterpriseAiPolicyDecisions,
  listEnterpriseAiProviderCredentials,
  quarantineEnterpriseAiMediaAsset,
  retryEnterpriseAiOutboxEvent
} from "@/features/enterprise/enterpriseApiAiJobs";
import type {
  EnterpriseAiBudgetSummary,
  EnterpriseAiJob,
  EnterpriseAiJobStatus,
  EnterpriseAiModelConfig,
  EnterpriseAiOperationsEvidenceCategory,
  EnterpriseAiOperationsEvidenceExportProfile,
  EnterpriseAiOperationsEvidenceResult,
  EnterpriseAiOperationsEvidenceStatus,
  EnterpriseAiProviderCredentialResponse,
  EnterpriseMediaAsset,
  EnterpriseOutboxEvent,
  EnterpriseOutboxEventStatus
} from "@/features/enterprise/enterpriseAiJobs";
import type { PolicyDecision } from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

type OutboxFilter = EnterpriseOutboxEventStatus | "all";
type EvidenceCategoryFilter = EnterpriseAiOperationsEvidenceCategory | "all";
type EvidenceStatusFilter = EnterpriseAiOperationsEvidenceStatus | "all";
type EvidenceLimit = 25 | 50 | 100;

interface EvidenceFilters {
  category: EvidenceCategoryFilter;
  exportProfile: EnterpriseAiOperationsEvidenceExportProfile;
  limit: EvidenceLimit;
  releaseGate?: string;
  status: EvidenceStatusFilter;
}

interface AiOperationsState {
  jobs: EnterpriseAiJob[];
  mediaAssets: EnterpriseMediaAsset[];
  modelConfigs: EnterpriseAiModelConfig[];
  outboxEvents: EnterpriseOutboxEvent[];
  policyDecisions: PolicyDecision[];
  providerCredentials: EnterpriseAiProviderCredentialResponse[];
  budget?: EnterpriseAiBudgetSummary;
}

const emptyState: AiOperationsState = {
  jobs: [],
  mediaAssets: [],
  modelConfigs: [],
  outboxEvents: [],
  policyDecisions: [],
  providerCredentials: []
};

const outboxFilters: OutboxFilter[] = ["all", "pending", "processing", "failed", "sent"];
const evidenceCategoryFilters: EvidenceCategoryFilter[] = [
  "all",
  "ai_evaluation_regression",
  "ai_provider_failover",
  "ai_provider_observability"
];
const evidenceStatusFilters: EvidenceStatusFilter[] = ["all", "failed", "passed"];
const evidenceExportProfiles: EnterpriseAiOperationsEvidenceExportProfile[] = [
  "procurement",
  "incident_review"
];
const evidenceLimitFilters: EvidenceLimit[] = [25, 50, 100];
const defaultEvidenceFilters: EvidenceFilters = {
  category: "all",
  exportProfile: "procurement",
  limit: 50,
  status: "all"
};

function statusTone(status: string): "neutral" | "success" | "warning" | "danger" {
  if (["succeeded", "sent", "available", "approved", "active", "allow"].includes(status)) {
    return "success";
  }

  if ([
    "queued",
    "running",
    "pending",
    "processing",
    "sandbox",
    "rotating",
    "require_approval"
  ].includes(status)) {
    return "warning";
  }

  if (["failed", "cancelled", "quarantined", "deleted", "disabled", "block"].includes(status)) {
    return "danger";
  }

  return "neutral";
}

function formatDate(value?: string) {
  if (!value) {
    return "not recorded";
  }

  return new Intl.DateTimeFormat("en", {
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    month: "short"
  }).format(new Date(value));
}

function shortId(value?: string) {
  return value ? value.slice(0, 8) : "none";
}

function formatCents(value?: number) {
  if (value === undefined) {
    return "unlimited";
  }

  return `$${(value / 100).toFixed(2)}`;
}

function evidenceCategoryLabel(category: EvidenceCategoryFilter) {
  switch (category) {
    case "ai_evaluation_regression":
      return "Eval regression";
    case "ai_provider_failover":
      return "Failover";
    case "ai_provider_observability":
      return "Provider SLA";
    default:
      return "All";
  }
}

function evidenceProfileLabel(profile: EnterpriseAiOperationsEvidenceExportProfile) {
  return profile === "incident_review" ? "Incident review" : "Procurement";
}

function evidenceStatusLabel(status: EvidenceStatusFilter) {
  return status === "all" ? "All" : status;
}

function redactSensitiveText(value?: string) {
  if (!value) {
    return "";
  }

  return value
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{10,}\b/g, "[redacted-api-key]")
    .replace(/\bBearer\s+[A-Za-z0-9._-]{10,}/gi, "Bearer [redacted-token]")
    .replace(/\b(?:postgres(?:ql)?|mysql|mongodb):\/\/[^\s]+/gi, "[redacted-database-url]")
    .replace(/\b(api[_-]?key|token|secret|password)=([^\s&]+)/gi, "$1=[redacted]");
}

function redactSecretReference(value?: string) {
  if (!value?.trim()) {
    return "secret ref not configured";
  }

  const scheme = value.trim().match(/^([a-z0-9_-]+):/i)?.[1];

  return scheme ? `${scheme}:redacted reference` : "redacted secret reference";
}

function jobCount(jobs: EnterpriseAiJob[], status: EnterpriseAiJobStatus) {
  return jobs.filter((job) => job.status === status).length;
}

export function AiOperationsScreen() {
  const [state, setState] = useState<AiOperationsState>(emptyState);
  const [evidenceState, setEvidenceState] = useState<EnterpriseAiOperationsEvidenceResult>({
    evidence: []
  });
  const [evidenceFilters, setEvidenceFilters] = useState<EvidenceFilters>(defaultEvidenceFilters);
  const [releaseGateDraft, setReleaseGateDraft] = useState("");
  const [outboxFilter, setOutboxFilter] = useState<OutboxFilter>("all");
  const [isLoading, setIsLoading] = useState(false);
  const [isEvidenceLoading, setIsEvidenceLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [evidenceError, setEvidenceError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();

  const loadOperations = useCallback(async () => {
    setIsLoading(true);
    setError(undefined);

    try {
      const [
        jobs,
        mediaAssets,
        modelConfigs,
        outboxEvents,
        policyDecisions,
        providerCredentials,
        budget
      ] = await Promise.all([
        listEnterpriseAiJobs({ limit: 50 }),
        listEnterpriseAiMediaAssets({ limit: 50 }),
        listEnterpriseAiModelConfigs(),
        listEnterpriseAiOutboxEvents({ limit: 100 }),
        listEnterpriseAiPolicyDecisions({ limit: 50 }),
        listEnterpriseAiProviderCredentials(),
        getEnterpriseAiBudgetSummary()
      ]);

      setState({
        budget,
        jobs,
        mediaAssets,
        modelConfigs,
        outboxEvents,
        policyDecisions,
        providerCredentials
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "AI operations failed to load.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void loadOperations();
    }, 0);

    return () => clearTimeout(timeout);
  }, [loadOperations]);

  const loadEvidence = useCallback(async () => {
    setIsEvidenceLoading(true);
    setEvidenceError(undefined);

    try {
      const result = await listEnterpriseAiOperationsEvidence({
        category: evidenceFilters.category === "all" ? undefined : evidenceFilters.category,
        exportProfile: evidenceFilters.exportProfile,
        limit: evidenceFilters.limit,
        releaseGate: evidenceFilters.releaseGate,
        status: evidenceFilters.status === "all" ? undefined : evidenceFilters.status
      });

      setEvidenceState(result);
    } catch (loadError) {
      setEvidenceError(
        loadError instanceof Error ? loadError.message : "AI operations evidence failed to load."
      );
    } finally {
      setIsEvidenceLoading(false);
    }
  }, [evidenceFilters]);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void loadEvidence();
    }, 0);

    return () => clearTimeout(timeout);
  }, [loadEvidence]);

  const visibleOutboxEvents = useMemo(
    () =>
      outboxFilter === "all"
        ? state.outboxEvents
        : state.outboxEvents.filter((event) => event.status === outboxFilter),
    [outboxFilter, state.outboxEvents]
  );
  const pendingOutbox = state.outboxEvents.filter((event) => event.status === "pending").length;
  const failedOutbox = state.outboxEvents.filter((event) => event.status === "failed").length;
  const approvedModels = state.modelConfigs.filter((config) => config.status === "approved").length;
  const blockedPolicyDecisions = state.policyDecisions.filter((decision) => decision.effect === "block").length;
  const reviewPolicyDecisions = state.policyDecisions.filter(
    (decision) => decision.effect === "require_approval"
  ).length;
  const activeCredentials = state.providerCredentials.filter((credential) => credential.status === "active").length;
  const evidenceSummary = evidenceState.exportBundle?.summary;
  const failedEvidence = evidenceSummary?.failed ?? evidenceState.evidence.filter((item) => item.status === "failed").length;
  const criticalEvidence =
    evidenceSummary?.critical ?? evidenceState.evidence.filter((item) => item.severity === "critical").length;

  const applyEvidenceReleaseGate = () => {
    const trimmedReleaseGate = releaseGateDraft.trim();
    setEvidenceFilters((current) => ({
      ...current,
      releaseGate: trimmedReleaseGate || undefined
    }));
  };

  const clearEvidenceReleaseGate = () => {
    setReleaseGateDraft("");
    setEvidenceFilters((current) => ({
      ...current,
      releaseGate: undefined
    }));
  };

  const runDispatch = async () => {
    setIsSaving(true);
    setError(undefined);
    setSuccessMessage(undefined);

    try {
      const result = await dispatchEnterpriseAiOutbox({
        limit: 10,
        maxAttempts: 5
      });
      setSuccessMessage(
        `Dispatch claimed ${result.claimed} event(s): ${result.sent} sent, ${result.retrying} retrying, ${result.failed} failed.`
      );
      await loadOperations();
    } catch (dispatchError) {
      setError(dispatchError instanceof Error ? dispatchError.message : "AI outbox dispatch failed.");
    } finally {
      setIsSaving(false);
    }
  };

  const retryOutboxEvent = async (event: EnterpriseOutboxEvent) => {
    setIsSaving(true);
    setError(undefined);
    setSuccessMessage(undefined);

    try {
      await retryEnterpriseAiOutboxEvent(event.id);
      setSuccessMessage(`Outbox event ${shortId(event.id)} moved back to pending.`);
      await loadOperations();
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : "AI outbox retry failed.");
    } finally {
      setIsSaving(false);
    }
  };

  const requestMediaAssetAccess = async (asset: EnterpriseMediaAsset) => {
    setIsSaving(true);
    setError(undefined);
    setSuccessMessage(undefined);

    try {
      const access = await createEnterpriseAiMediaAssetAccess(asset.id, {
        expiresInSeconds: 300
      });
      setSuccessMessage(`Signed access for ${shortId(asset.id)} expires ${formatDate(access.expiresAt)}.`);
      await Linking.openURL(access.url);
    } catch (accessError) {
      setError(accessError instanceof Error ? accessError.message : "Media asset access failed.");
    } finally {
      setIsSaving(false);
    }
  };

  const quarantineMediaAsset = async (asset: EnterpriseMediaAsset) => {
    setIsSaving(true);
    setError(undefined);
    setSuccessMessage(undefined);

    try {
      await quarantineEnterpriseAiMediaAsset(asset.id, {
        reason: "Operator quarantine from AI Operations."
      });
      setSuccessMessage(`Media asset ${shortId(asset.id)} moved to quarantine.`);
      await loadOperations();
    } catch (quarantineError) {
      setError(quarantineError instanceof Error ? quarantineError.message : "Media asset quarantine failed.");
    } finally {
      setIsSaving(false);
    }
  };

  const deleteMediaAsset = async (asset: EnterpriseMediaAsset) => {
    setIsSaving(true);
    setError(undefined);
    setSuccessMessage(undefined);

    try {
      await deleteEnterpriseAiMediaAsset(asset.id, {
        reason: "Operator delete from AI Operations."
      });
      setSuccessMessage(`Media asset ${shortId(asset.id)} marked deleted.`);
      await loadOperations();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Media asset delete failed.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <BrainCircuit size={24} color={colors.primaryDark} />
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>AI Operations</Text>
          <Text style={styles.subtitle}>
            Provider jobs, generated media, and outbox delivery controls.
          </Text>
        </View>
      </View>

      <EnterpriseStatusBanner />

      {error ? (
        <View accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.messagePanel}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}
      {successMessage ? (
        <View accessibilityLiveRegion="polite" accessibilityRole="summary" style={styles.successPanel}>
          <Text style={styles.successText}>{successMessage}</Text>
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="AI jobs"
          value={state.jobs.length}
          helper={`${jobCount(state.jobs, "running")} running, ${jobCount(state.jobs, "failed")} failed`}
          icon={<Bot size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Media assets"
          value={state.mediaAssets.length}
          helper={`${state.mediaAssets.filter((asset) => asset.status === "available").length} available`}
          icon={<Image size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Outbox queue"
          value={pendingOutbox}
          helper={`${failedOutbox} failed, ${state.outboxEvents.length} tracked`}
          icon={<Boxes size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Credential health"
          value={activeCredentials}
          helper={`${state.providerCredentials.length} provider credential(s)`}
          icon={<BrainCircuit size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="AI budget"
          value={formatCents(state.budget?.budgetAvailableCents)}
          helper={`${formatCents(state.budget?.budgetUsedCents)} used, ${formatCents(state.budget?.budgetReservedCents)} reserved`}
          icon={<Boxes size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Archived evidence"
          value={evidenceSummary?.total ?? evidenceState.evidence.length}
          helper={`${failedEvidence} failed, ${criticalEvidence} critical`}
          icon={<Archive size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Policy guard"
          value={blockedPolicyDecisions}
          helper={`${reviewPolicyDecisions} review, ${state.policyDecisions.length} preflight`}
          icon={<ShieldCheck size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.toolbar}>
        <View style={styles.filterRow}>
          {outboxFilters.map((filter) => (
            <SelectChip
              key={filter}
              label={filter}
              selected={outboxFilter === filter}
              onPress={() => setOutboxFilter(filter)}
            />
          ))}
        </View>
        <View style={styles.actionRow}>
          <PrimaryButton
            label={isLoading ? "Refreshing" : "Refresh"}
            variant="secondary"
            disabled={isLoading || isSaving}
            onPress={() => void loadOperations()}
            icon={<RefreshCw size={17} color={colors.text} />}
            style={styles.actionButton}
          />
          <PrimaryButton
            label={isSaving ? "Dispatching" : "Dispatch"}
            disabled={isLoading || isSaving || pendingOutbox === 0}
            onPress={() => void runDispatch()}
            icon={<Send size={17} color="#ffffff" />}
            style={styles.actionButton}
          />
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Archived Evidence Exports</Text>
          <StatusPill
            label={isEvidenceLoading ? "loading" : evidenceProfileLabel(evidenceFilters.exportProfile)}
            tone={failedEvidence ? "danger" : "success"}
          />
        </View>

        <View accessibilityRole="toolbar" style={styles.toolbar}>
          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Category</Text>
            <View style={styles.filterRow}>
              {evidenceCategoryFilters.map((filter) => (
                <SelectChip
                  key={filter}
                  label={evidenceCategoryLabel(filter)}
                  selected={evidenceFilters.category === filter}
                  onPress={() => setEvidenceFilters((current) => ({ ...current, category: filter }))}
                />
              ))}
            </View>
          </View>

          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Status</Text>
            <View style={styles.filterRow}>
              {evidenceStatusFilters.map((filter) => (
                <SelectChip
                  key={filter}
                  label={evidenceStatusLabel(filter)}
                  selected={evidenceFilters.status === filter}
                  onPress={() => setEvidenceFilters((current) => ({ ...current, status: filter }))}
                />
              ))}
            </View>
          </View>

          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Export profile</Text>
            <View style={styles.filterRow}>
              {evidenceExportProfiles.map((profile) => (
                <SelectChip
                  key={profile}
                  label={evidenceProfileLabel(profile)}
                  selected={evidenceFilters.exportProfile === profile}
                  onPress={() => setEvidenceFilters((current) => ({ ...current, exportProfile: profile }))}
                />
              ))}
            </View>
          </View>

          <View style={styles.filterGroup}>
            <Text style={styles.filterLabel}>Limit</Text>
            <View style={styles.filterRow}>
              {evidenceLimitFilters.map((limit) => (
                <SelectChip
                  key={limit}
                  label={`${limit}`}
                  selected={evidenceFilters.limit === limit}
                  onPress={() => setEvidenceFilters((current) => ({ ...current, limit }))}
                />
              ))}
            </View>
          </View>

          <View style={styles.releaseGateRow}>
            <View style={styles.releaseGateField}>
              <Text style={styles.filterLabel}>Release gate</Text>
              <TextInput
                accessibilityLabel="Release gate evidence filter"
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setReleaseGateDraft}
                onSubmitEditing={applyEvidenceReleaseGate}
                placeholder="verify:enterprise-ai-eval-failover"
                placeholderTextColor={colors.textSoft}
                style={styles.releaseGateInput}
                value={releaseGateDraft}
              />
            </View>
            <PrimaryButton
              label="Apply"
              variant="secondary"
              disabled={isEvidenceLoading}
              onPress={applyEvidenceReleaseGate}
              style={styles.compactButton}
            />
            <PrimaryButton
              label="Clear"
              variant="ghost"
              disabled={isEvidenceLoading && !evidenceFilters.releaseGate}
              onPress={clearEvidenceReleaseGate}
              style={styles.compactButton}
            />
          </View>
        </View>

        {evidenceError ? (
          <View accessibilityLiveRegion="assertive" accessibilityRole="alert" style={styles.messagePanel}>
            <Text style={styles.errorText}>{evidenceError}</Text>
          </View>
        ) : null}

        {evidenceState.exportBundle ? (
          <View style={styles.evidenceSummaryGrid}>
            <View style={styles.summaryTile}>
              <Text style={styles.summaryLabel}>Export records</Text>
              <Text style={styles.summaryValue}>{evidenceState.exportBundle.summary.total}</Text>
              <Text style={styles.rowMeta}>Generated {formatDate(evidenceState.exportBundle.generatedAt)}</Text>
            </View>
            <View style={styles.summaryTile}>
              <Text style={styles.summaryLabel}>Failed evidence</Text>
              <Text style={styles.summaryValue}>{evidenceState.exportBundle.summary.failed}</Text>
              <Text style={styles.rowMeta}>{evidenceState.exportBundle.summary.critical} critical record(s)</Text>
            </View>
            <View style={styles.summaryTileWide}>
              <Text style={styles.summaryLabel}>Export checklist</Text>
              {evidenceState.exportBundle.checklist.slice(0, 4).map((item) => (
                <View key={item} style={styles.checklistItem}>
                  <ClipboardCheck size={15} color={colors.success} />
                  <Text style={styles.checklistText}>{redactSensitiveText(item)}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {isEvidenceLoading ? (
          <View accessibilityLiveRegion="polite" accessibilityRole="progressbar" style={styles.emptyPanel}>
            <Text style={styles.emptyTitle}>Loading archived AI evidence</Text>
          </View>
        ) : evidenceState.evidence.length ? (
          <View accessibilityRole="list" style={styles.list}>
            {evidenceState.evidence.slice(0, 10).map((evidence) => (
              <View key={evidence.id} accessibilityRole="summary" style={styles.rowCard}>
                <View style={styles.rowTop}>
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle}>{redactSensitiveText(evidence.title)}</Text>
                    <Text style={styles.rowMeta}>
                      {evidenceCategoryLabel(evidence.category)} · {evidence.releaseGate} · {shortId(evidence.id)}
                    </Text>
                  </View>
                  <StatusPill label={evidence.status} tone={statusTone(evidence.status)} />
                </View>
                <View style={styles.evidenceDetailGrid}>
                  <Text style={styles.rowMeta}>
                    Checks {evidence.checks.passed}/{evidence.checks.total} passed · completed {formatDate(evidence.completedAt)}
                  </Text>
                  <Text style={styles.rowMeta}>Source sha {shortId(evidence.sourceReport.sha256)}</Text>
                  <Text style={styles.rowMeta}>{evidence.incidentUse}</Text>
                </View>
                {evidence.recommendations[0] ? (
                  <Text numberOfLines={2} style={styles.rowMeta}>
                    {redactSensitiveText(evidence.recommendations[0])}
                  </Text>
                ) : null}
                {evidence.checks.failed.length ? (
                  <Text numberOfLines={2} style={styles.errorInline}>
                    {redactSensitiveText(evidence.checks.failed.join(", "))}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyPanel}>
            <Text style={styles.emptyTitle}>No archived AI evidence matches these export filters</Text>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Outbox Events</Text>
          <StatusPill label={`${visibleOutboxEvents.length} visible`} />
        </View>
        {visibleOutboxEvents.length ? (
          <View style={styles.list}>
            {visibleOutboxEvents.slice(0, 12).map((event) => (
              <View key={event.id} style={styles.rowCard}>
                <View style={styles.rowTop}>
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle}>{event.eventType}</Text>
                    <Text style={styles.rowMeta}>
                      {event.aggregateType} · {shortId(event.aggregateId)} · {event.attempts} attempt(s)
                    </Text>
                  </View>
                  <StatusPill label={event.status} tone={statusTone(event.status)} />
                </View>
                <View style={styles.rowFooter}>
                  <Text style={styles.rowMeta}>Available {formatDate(event.availableAt)}</Text>
                  {event.lastError ? (
                    <Text numberOfLines={2} style={styles.errorInline}>
                      {redactSensitiveText(event.lastError)}
                    </Text>
                  ) : null}
                </View>
                {event.status === "failed" ? (
                  <PrimaryButton
                    label="Retry"
                    variant="secondary"
                    disabled={isSaving}
                    onPress={() => void retryOutboxEvent(event)}
                    icon={<RotateCcw size={16} color={colors.text} />}
                    style={styles.compactButton}
                  />
                ) : null}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyPanel}>
            <Text style={styles.emptyTitle}>No outbox events in this view</Text>
          </View>
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Policy Guard</Text>
          <StatusPill label={`${state.policyDecisions.length} preflight`} />
        </View>
        {state.policyDecisions.length ? (
          <View style={styles.list}>
            {state.policyDecisions.slice(0, 8).map((decision) => (
              <View key={decision.id} style={styles.rowCard}>
                <View style={styles.rowTop}>
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle}>{decision.action}</Text>
                    <Text style={styles.rowMeta}>
                      {decision.actorName} · {formatDate(decision.createdAt)} · {shortId(decision.requestId)}
                    </Text>
                  </View>
                  <StatusPill label={decision.effect} tone={statusTone(decision.effect)} />
                </View>
                {decision.reasons[0] ? (
                  <Text numberOfLines={2} style={styles.rowMeta}>
                    {redactSensitiveText(decision.reasons[0])}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyPanel}>
            <Text style={styles.emptyTitle}>No AI policy decisions</Text>
          </View>
        )}
      </View>

      <View style={styles.twoColumn}>
        <View style={styles.sectionColumn}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Generation Jobs</Text>
            <StatusPill label={`${state.jobs.length}`} />
          </View>
          <View style={styles.list}>
            {state.jobs.slice(0, 6).map((job) => (
              <View key={job.id} style={styles.rowCard}>
                <View style={styles.rowTop}>
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle}>{job.modelId}</Text>
                    <Text style={styles.rowMeta}>
                      {job.providerKey} · {job.modality} · {formatDate(job.createdAt)}
                    </Text>
                  </View>
                  <StatusPill label={job.status} tone={statusTone(job.status)} />
                </View>
                {job.errorMessage ? (
                  <Text numberOfLines={2} style={styles.errorInline}>
                    {redactSensitiveText(job.errorMessage)}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        </View>

        <View style={styles.sectionColumn}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Media Assets</Text>
            <StatusPill label={`${state.mediaAssets.length}`} />
          </View>
          <View style={styles.list}>
            {state.mediaAssets.slice(0, 6).map((asset) => (
              <View key={asset.id} style={styles.rowCard}>
                <View style={styles.rowTop}>
                  <View style={styles.rowCopy}>
                    <Text numberOfLines={1} style={styles.rowTitle}>
                      {asset.storageKey}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {asset.storageProvider} · {asset.contentType} · {formatDate(asset.createdAt)}
                    </Text>
                  </View>
                  <StatusPill label={asset.status} tone={statusTone(asset.status)} />
                </View>
                <View style={styles.mediaActionRow}>
                  {asset.status === "available" ? (
                    <PrimaryButton
                      label="Access"
                      variant="secondary"
                      disabled={isSaving}
                      onPress={() => void requestMediaAssetAccess(asset)}
                      icon={<ExternalLink size={16} color={colors.text} />}
                      style={styles.compactButton}
                    />
                  ) : null}
                  {asset.status === "available" ? (
                    <PrimaryButton
                      label="Quarantine"
                      variant="secondary"
                      disabled={isSaving}
                      onPress={() => void quarantineMediaAsset(asset)}
                      icon={<ShieldAlert size={16} color={colors.text} />}
                      style={styles.compactButton}
                    />
                  ) : null}
                  {asset.status !== "deleted" ? (
                    <PrimaryButton
                      label="Delete"
                      variant="secondary"
                      disabled={isSaving}
                      onPress={() => void deleteMediaAsset(asset)}
                      icon={<Trash2 size={16} color={colors.danger} />}
                      style={styles.compactButton}
                    />
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Model Governance</Text>
          <StatusPill label={`${approvedModels} approved`} />
        </View>
        <View style={styles.modelGrid}>
          {state.modelConfigs.map((config) => (
            <View key={config.id} style={styles.modelCard}>
              <View style={styles.rowTop}>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>{config.displayName}</Text>
                  <Text style={styles.rowMeta}>
                    {config.providerKey} · {config.modality} · {config.modelId}
                  </Text>
                </View>
                <StatusPill label={config.status} tone={statusTone(config.status)} />
              </View>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Provider Credentials</Text>
          <StatusPill label={`${activeCredentials} active`} />
        </View>
        <View style={styles.modelGrid}>
          {state.providerCredentials.map((credential) => (
            <View key={credential.id} style={styles.modelCard}>
              <View style={styles.rowTop}>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>{credential.displayName}</Text>
                  <Text style={styles.rowMeta}>
                    {credential.providerKey} · {credential.credentialType} · {redactSecretReference(credential.secretRef)}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {credential.allowedModalities.length
                      ? credential.allowedModalities.join(", ")
                      : "all modalities"} · used {formatDate(credential.lastUsedAt)}
                  </Text>
                </View>
                <StatusPill label={credential.status} tone={statusTone(credential.status)} />
              </View>
            </View>
          ))}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 92,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.lg
  },
  headerIcon: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  headerCopy: {
    flex: 1,
    minWidth: 0
  },
  title: {
    ...typography.h1,
    color: colors.text
  },
  subtitle: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.xs
  },
  metricGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md
  },
  toolbar: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  actionButton: {
    minWidth: 150,
    flexGrow: 1
  },
  filterGroup: {
    gap: spacing.xs
  },
  filterLabel: {
    ...typography.caption,
    color: colors.textMuted
  },
  releaseGateRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: spacing.sm
  },
  releaseGateField: {
    minWidth: 260,
    flex: 1,
    gap: spacing.xs
  },
  releaseGateInput: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: "#ffffff",
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  section: {
    gap: spacing.md
  },
  sectionHeader: {
    minHeight: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  sectionTitle: {
    ...typography.h3,
    flex: 1,
    color: colors.text
  },
  list: {
    gap: spacing.sm
  },
  rowCard: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  rowTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md
  },
  rowCopy: {
    flex: 1,
    minWidth: 0
  },
  rowTitle: {
    ...typography.label,
    color: colors.text
  },
  rowMeta: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs
  },
  rowFooter: {
    gap: spacing.xs
  },
  errorInline: {
    ...typography.caption,
    color: colors.danger
  },
  evidenceSummaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  summaryTile: {
    minWidth: 180,
    flexGrow: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  summaryTileWide: {
    minWidth: 280,
    flexGrow: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md,
    gap: spacing.xs
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.textMuted
  },
  summaryValue: {
    ...typography.h2,
    color: colors.text,
    marginTop: spacing.xs
  },
  checklistItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.xs
  },
  checklistText: {
    ...typography.caption,
    flex: 1,
    color: colors.text
  },
  evidenceDetailGrid: {
    gap: spacing.xs
  },
  compactButton: {
    alignSelf: "flex-start",
    minHeight: 38,
    paddingVertical: spacing.sm
  },
  mediaActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  twoColumn: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md
  },
  sectionColumn: {
    minWidth: 280,
    flex: 1,
    gap: spacing.md
  },
  modelGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  modelCard: {
    minWidth: 260,
    flexGrow: 1,
    flexShrink: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  messagePanel: {
    borderWidth: 1,
    borderColor: "#ffcbc5",
    borderRadius: 8,
    backgroundColor: colors.dangerSoft,
    padding: spacing.md
  },
  successPanel: {
    borderWidth: 1,
    borderColor: "#bce3c5",
    borderRadius: 8,
    backgroundColor: "#eaf7ed",
    padding: spacing.md
  },
  errorText: {
    ...typography.body,
    color: colors.danger
  },
  successText: {
    ...typography.body,
    color: colors.success
  },
  emptyPanel: {
    minHeight: 72,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  emptyTitle: {
    ...typography.label,
    color: colors.textMuted
  }
});
