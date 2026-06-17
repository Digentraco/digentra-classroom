import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  GitBranch,
  Images,
  LibraryBig,
  Palette,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { evaluateOperationalPolicyGate } from "@/features/enterprise/policyGate";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  TemplateGovernanceStatus,
  TemplateLifecycleStatus,
  TemplateVisibility
} from "@/features/enterprise/types";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { titleCase } from "@/utils/format";

function governanceTone(status: TemplateGovernanceStatus) {
  if (status === "school_safe") {
    return "success" as const;
  }

  return status === "blocked" ? "danger" : "warning";
}

function lifecycleTone(status: TemplateLifecycleStatus) {
  if (status === "published") {
    return "success" as const;
  }

  return status === "archived" ? "danger" : "warning";
}

function shortDate(value?: string) {
  if (!value) {
    return "No review date";
  }

  return new Date(value).toLocaleDateString();
}

function defaultDueDate() {
  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + 7);
  dueDate.setHours(15, 0, 0, 0);
  return dueDate.toISOString();
}

export function TemplateLibraryScreen() {
  const {
    snapshot,
    recordTemplateUse,
    createAssignmentFromTemplate,
    createTemplateVersion,
    rollbackTemplateVersion,
    loadTemplateLineage,
    templateLineageReport,
    updateTemplateGovernance,
    isSaving,
    error,
    clearError
  } = useEnterpriseStore();
  const setCurrentResource = useResourceStore((state) => state.setCurrentResource);
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | TemplateVisibility>("all");
  const [organizationFilter, setOrganizationFilter] = useState("all");
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();
  const [lineageTemplateId, setLineageTemplateId] = useState<string>();
  useEnterpriseHydration();
  const districtTemplates = snapshot.templates.filter((template) => template.visibility === "district");
  const schoolSafeTemplates = snapshot.templates.filter(
    (template) => template.governanceStatus === "school_safe"
  );
  const assignableTemplates = snapshot.templates.filter(
    (template) =>
      template.resource &&
      template.lifecycleStatus === "published" &&
      template.governanceStatus === "school_safe"
  );
  const rubricReadyTemplates = assignableTemplates.filter(
    (template) => template.rubric?.criteria.length
  );
  const recentlyAssignedTemplates = snapshot.templates.filter(
    (template) => template.lastAssignedAt
  );
  const versionedTemplates = snapshot.templates.filter(
    (template) => (template.versionHistory?.length ?? 0) > 0
  );
  const templatesNeedingReview = snapshot.templates.filter(
    (template) =>
      template.lifecycleStatus === "needs_review" ||
      template.governanceStatus === "needs_review"
  );
  const templatePublishGate = useMemo(
    () =>
      evaluateOperationalPolicyGate(snapshot, {
        label: "template publish",
        actions: ["template.publish"]
      }),
    [snapshot]
  );
  const totalTemplateUsage = snapshot.templates.reduce(
    (total, template) => total + template.usageCount,
    0
  );
  const templates = useMemo(
    () =>
      snapshot.templates.filter(
        (template) =>
          (visibilityFilter === "all" || template.visibility === visibilityFilter) &&
          (organizationFilter === "all" || template.organizationUnitId === organizationFilter)
      ),
    [organizationFilter, snapshot.templates, visibilityFilter]
  );
  const selectedLineageTemplate =
    snapshot.templates.find((template) => template.id === lineageTemplateId) ??
    templateLineageReport?.template ??
    assignableTemplates[0] ??
    snapshot.templates[0];
  const displayedLineage =
    templateLineageReport?.template.id === selectedLineageTemplate?.id
      ? templateLineageReport
      : undefined;

  async function openTemplate(templateId: string) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    const template = snapshot.templates.find((item) => item.id === templateId);
    if (!template?.resource) {
      setLocalError("Template has no attached resource preview.");
      return;
    }

    try {
      await recordTemplateUse({ id: templateId, useContext: "preview" });
      setCurrentResource(template.resource);
      setSuccessMessage("Template usage was recorded.");
      router.push("/preview");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Template could not be opened.");
    }
  }

  async function assignTemplate(templateId: string) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    const template = snapshot.templates.find((item) => item.id === templateId);
    const classroom =
      snapshot.classrooms.find(
        (item) => item.organizationUnitId === template?.organizationUnitId
      ) ?? snapshot.classrooms[0];

    if (!template) {
      setLocalError("Template could not be found.");
      return;
    }

    if (!classroom) {
      setLocalError("Create a classroom before assigning templates.");
      return;
    }

    try {
      const result = await createAssignmentFromTemplate({
        templateId,
        classroomId: classroom.id,
        dueAt: defaultDueDate(),
        attachRubric: true,
        publishImmediately: false,
        syncToLms: false
      });
      const warningText = result.warnings.length
        ? ` Warnings: ${result.warnings.slice(0, 2).join(" ")}`
        : "";

      setSuccessMessage(
        `Assignment draft created for ${classroom.name}: ${result.assignment.title}.${warningText}`
      );
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Template assignment failed.");
    }
  }

  async function openLineage(templateId: string) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);
    setLineageTemplateId(templateId);

    try {
      await loadTemplateLineage(templateId);
      setSuccessMessage("Template lineage report loaded.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Template lineage could not be loaded.");
    }
  }

  async function createVersion(templateId: string) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);
    setLineageTemplateId(templateId);

    const template = snapshot.templates.find((item) => item.id === templateId);

    if (!template) {
      setLocalError("Template could not be found.");
      return;
    }

    try {
      const result = await createTemplateVersion({
        id: templateId,
        title: template.title,
        tags: template.tags,
        governanceNote: "Draft revision created for curriculum review before republishing.",
        changeSummary: "Created a governed draft revision from the template library."
      });
      setSuccessMessage(
        `${result.template.title} is now v${result.template.version} and needs review before assignment.`
      );
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Template version could not be created.");
    }
  }

  async function rollbackVersion(templateId: string) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);
    setLineageTemplateId(templateId);

    const template = snapshot.templates.find((item) => item.id === templateId);
    const rollbackTarget = template?.versionHistory?.[0];

    if (!template || !rollbackTarget) {
      setLocalError("No rollback version is available for this template.");
      return;
    }

    try {
      const result = await rollbackTemplateVersion({
        id: templateId,
        versionId: rollbackTarget.id,
        rollbackNote: `Rolled back to v${rollbackTarget.version} from the template library.`
      });
      setSuccessMessage(
        `${result.template.title} rolled forward to v${result.template.version} from v${rollbackTarget.version}.`
      );
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Template rollback failed.");
    }
  }

  async function markNeedsReview(templateId: string) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await updateTemplateGovernance({
        id: templateId,
        lifecycleStatus: "needs_review",
        governanceStatus: "needs_review",
        governanceNote: "Marked for curriculum review from template library."
      });
      setSuccessMessage("Template was marked for review.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Template review update failed.");
    }
  }

  async function archiveTemplate(templateId: string) {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    try {
      await updateTemplateGovernance({
        id: templateId,
        lifecycleStatus: "archived",
        governanceStatus: "blocked",
        governanceNote: "Archived from template library governance."
      });
      setSuccessMessage("Template was archived.");
    } catch (error) {
      setLocalError(error instanceof Error ? error.message : "Template archive failed.");
    }
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <LibraryBig size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Template Library</Text>
        <Text style={styles.subtitle}>
          Reusable school templates, print themes, flashcards, posters, and internal content packs scoped by organization.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {(localError || error || successMessage) ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{localError || error || successMessage}</Text>
        </View>
      ) : null}

      {templatePublishGate.blocked ? (
        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Compliance gate blocking new template publish</Text>
          {templatePublishGate.blockers.slice(0, 3).map((blocker) => (
            <Text key={blocker} style={styles.noticeText}>- {blocker}</Text>
          ))}
        </View>
      ) : null}

      <View style={styles.actionRow}>
        <PrimaryButton
          label="Create Resource"
          onPress={() => router.push("/create")}
          icon={<Plus size={17} color="#ffffff" />}
          style={styles.actionButton}
        />
        <PrimaryButton
          label="Source Import"
          variant="secondary"
          onPress={() => router.push("/import-material")}
          icon={<Images size={17} color={colors.text} />}
          style={styles.actionButton}
        />
      </View>

      <View style={styles.metricGrid}>
        <MetricCard
          label="District templates"
          value={districtTemplates.length}
          helper="tenant-wide library"
          icon={<LibraryBig size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="School-safe"
          value={schoolSafeTemplates.length}
          helper={`${templatesNeedingReview.length} need review`}
          icon={<ShieldCheck size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Template usage"
          value={totalTemplateUsage}
          helper="tracked opens"
          icon={<CheckCircle2 size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Assignable"
          value={assignableTemplates.length}
          helper={`${rubricReadyTemplates.length} rubric-ready`}
          icon={<ClipboardCheck size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Recently assigned"
          value={recentlyAssignedTemplates.length}
          helper="template-to-classroom pipeline"
          icon={<Send size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Versioned"
          value={versionedTemplates.length}
          helper="rollback-ready templates"
          icon={<GitBranch size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Governed Resource Library</Text>
          <Palette size={18} color={colors.textMuted} />
        </View>

        <View style={styles.filterGroup}>
          {(["all", "private", "school", "district"] as const).map((visibility) => (
            <SelectChip
              key={visibility}
              label={visibility === "all" ? "All" : titleCase(visibility)}
              selected={visibilityFilter === visibility}
              onPress={() => setVisibilityFilter(visibility)}
            />
          ))}
        </View>
        <View style={styles.filterGroup}>
          <SelectChip
            label="All orgs"
            selected={organizationFilter === "all"}
            onPress={() => setOrganizationFilter("all")}
          />
          {snapshot.organizationUnits.map((unit) => (
            <SelectChip
              key={unit.id}
              label={unit.name}
              selected={organizationFilter === unit.id}
              onPress={() => setOrganizationFilter(unit.id)}
            />
          ))}
        </View>

        {templates.map((template) => (
          <Pressable key={template.id} style={styles.templateCard}>
            <View style={styles.templateCopy}>
              <View style={styles.titleRow}>
                <Text style={styles.templateTitle}>{template.title}</Text>
                <StatusPill label={`v${template.version}`} />
              </View>
              <Text style={styles.templateMeta}>
                {titleCase(template.resourceType)} - {titleCase(template.subject)} -{" "}
                {template.gradeBand}
              </Text>
              <Text style={styles.templateMeta}>
                {template.organizationUnitName ?? "Tenant scope"} -{" "}
                {template.createdByName ?? "System"}
              </Text>
              <Text style={styles.templateMeta}>
                {template.provenanceSummary} Review due {shortDate(template.reviewDueAt)}.
              </Text>
              <Text style={styles.templateMeta}>
                {(template.standardIds?.length ?? 0)} standard(s) -{" "}
                {template.rubric
                  ? `${template.rubric.criteria.length} rubric criteria`
                  : "No rubric attached"}
                {template.lastAssignedAt
                  ? ` - last assigned ${shortDate(template.lastAssignedAt)}`
                  : ""}
              </Text>
              <Text style={styles.templateMeta}>
                Current version v{template.version}
                {template.versionHistory?.length
                  ? ` - ${template.versionHistory.length} rollback point(s)`
                  : " - no rollback points yet"}
                {template.currentVersionApprovalStatus
                  ? ` - approval ${template.currentVersionApprovalStatus.replace(/_/g, " ")}`
                  : ""}
                {template.changeSummary ? ` - ${template.changeSummary}` : ""}
              </Text>
              <Text style={styles.templateMeta}>
                Used {template.usageCount} time(s)
                {template.lastUsedByName ? ` - last by ${template.lastUsedByName}` : ""}
              </Text>
              <View style={styles.tagRow}>
                {template.tags.slice(0, 4).map((tag) => (
                  <StatusPill key={tag} label={titleCase(tag)} />
                ))}
              </View>
            </View>
            <View style={styles.statusColumn}>
              <StatusPill
                label={template.visibility}
                tone={template.visibility === "district" ? "success" : "neutral"}
              />
              <StatusPill
                label={titleCase(template.lifecycleStatus)}
                tone={lifecycleTone(template.lifecycleStatus)}
              />
              <StatusPill
                label={titleCase(template.governanceStatus)}
                tone={governanceTone(template.governanceStatus)}
              />
              {template.resource ? (
                <PrimaryButton
                  label={isSaving ? "Opening..." : "Use"}
                  variant="secondary"
                  disabled={
                    isSaving ||
                    template.lifecycleStatus === "archived" ||
                    template.governanceStatus === "blocked"
                  }
                  onPress={() => void openTemplate(template.id)}
                />
              ) : null}
              {template.resource ? (
                <PrimaryButton
                  label={isSaving ? "Assigning..." : "Assign"}
                  variant="secondary"
                  icon={<Send size={14} color={colors.text} />}
                  disabled={
                    isSaving ||
                    template.lifecycleStatus !== "published" ||
                    template.governanceStatus !== "school_safe"
                  }
                  onPress={() => void assignTemplate(template.id)}
                />
              ) : null}
              <PrimaryButton
                label="Lineage"
                variant="ghost"
                icon={<GitBranch size={14} color={colors.primaryDark} />}
                disabled={isSaving}
                onPress={() => void openLineage(template.id)}
              />
              {template.lifecycleStatus !== "archived" ? (
                <PrimaryButton
                  label="New Version"
                  variant="ghost"
                  disabled={isSaving}
                  onPress={() => void createVersion(template.id)}
                />
              ) : null}
              {template.versionHistory?.length ? (
                <PrimaryButton
                  label="Rollback"
                  variant="ghost"
                  icon={<RotateCcw size={14} color={colors.primaryDark} />}
                  disabled={isSaving}
                  onPress={() => void rollbackVersion(template.id)}
                />
              ) : null}
              {template.lifecycleStatus !== "needs_review" ? (
                <PrimaryButton
                  label="Review"
                  variant="ghost"
                  disabled={isSaving}
                  onPress={() => void markNeedsReview(template.id)}
                />
              ) : null}
              {template.lifecycleStatus !== "archived" ? (
                <PrimaryButton
                  label="Archive"
                  variant="danger"
                  icon={<Archive size={14} color={colors.danger} />}
                  disabled={isSaving}
                  onPress={() => void archiveTemplate(template.id)}
                />
              ) : null}
            </View>
          </Pressable>
        ))}
        {!templates.length ? (
          <Text style={styles.body}>No templates match the selected scope.</Text>
        ) : null}
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Version Governance & Assignment Lineage</Text>
          <GitBranch size={18} color={colors.textMuted} />
        </View>
        {selectedLineageTemplate ? (
          <>
            <Text style={styles.body}>
              {selectedLineageTemplate.title} v{selectedLineageTemplate.version}
              {selectedLineageTemplate.rollbackOfVersionId
                ? ` - restored from ${selectedLineageTemplate.rollbackOfVersionId}`
                : ""}
            </Text>
            {!displayedLineage ? (
              <Text style={styles.templateMeta}>
                Select Lineage on a template card to load audited assignment history.
              </Text>
            ) : null}
            <View style={styles.lineageGrid}>
              {(displayedLineage?.versions ?? [
                ...(selectedLineageTemplate.versionHistory ?? []),
                {
                  id: selectedLineageTemplate.currentVersionId ?? selectedLineageTemplate.id,
                  version: selectedLineageTemplate.version,
                  changeSummary: selectedLineageTemplate.changeSummary ?? "Current version",
                  createdAt: selectedLineageTemplate.versionCreatedAt ?? selectedLineageTemplate.createdAt
                }
              ])
                .slice(0, 4)
                .map((version) => (
                  <View key={version.id} style={styles.lineageItem}>
                    <Text style={styles.lineageTitle}>v{version.version}</Text>
                    <Text style={styles.templateMeta}>{version.changeSummary}</Text>
                    <Text style={styles.templateMeta}>{shortDate(version.createdAt)}</Text>
                  </View>
                ))}
            </View>
            {displayedLineage ? (
              <View style={styles.lineageList}>
                <Text style={styles.templateTitle}>
                  {displayedLineage.totalAssignments} assignment(s) from this template
                </Text>
                {displayedLineage.assignments.slice(0, 4).map((assignment) => (
                  <View key={assignment.assignmentId} style={styles.lineageRow}>
                    <View style={styles.templateCopy}>
                      <Text style={styles.templateTitle}>{assignment.title}</Text>
                      <Text style={styles.templateMeta}>
                        {assignment.classroomName ?? assignment.classroomId} - due{" "}
                        {shortDate(assignment.dueAt)}
                      </Text>
                    </View>
                    <StatusPill
                      label={`v${assignment.sourceTemplateVersion ?? "?"}`}
                      tone={assignment.studentVisible ? "success" : "neutral"}
                    />
                  </View>
                ))}
                {!displayedLineage.assignments.length ? (
                  <Text style={styles.templateMeta}>
                    No classroom assignments have been created from this template yet.
                  </Text>
                ) : null}
              </View>
            ) : null}
          </>
        ) : (
          <Text style={styles.body}>No templates are available for lineage review.</Text>
        )}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Template Visual Outputs</Text>
        <Text style={styles.body}>
          Flashcards and infographic posters now use template-based layouts first. Premium image generation can be layered on later without making core PDFs expensive.
        </Text>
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
  actionRow: { flexDirection: "row", gap: spacing.sm },
  actionButton: { flex: 1 },
  notice: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  noticeTitle: { ...typography.label, color: colors.text, marginBottom: spacing.xs },
  noticeText: { ...typography.body, color: colors.text },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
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
  filterGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  templateCard: {
    minHeight: 112,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  templateCopy: { flex: 1, gap: 3 },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.xs },
  templateTitle: { ...typography.label, color: colors.text },
  templateMeta: { ...typography.caption, color: colors.textMuted },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, paddingTop: spacing.xs },
  statusColumn: { gap: spacing.xs, alignItems: "flex-end", width: 156 },
  lineageGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  lineageItem: {
    minWidth: 150,
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: spacing.sm,
    backgroundColor: colors.background
  },
  lineageTitle: { ...typography.label, color: colors.text },
  lineageList: { gap: spacing.sm },
  lineageRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm
  },
  body: { ...typography.body, color: colors.text }
});
