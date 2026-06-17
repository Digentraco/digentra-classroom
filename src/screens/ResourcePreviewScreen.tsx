import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  ArrowDownToLine,
  BookOpen,
  ClipboardCheck,
  RefreshCcw,
  Save,
  Send,
  SlidersHorizontal
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { GeneratedResourceView } from "@/components/GeneratedResourceView";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import {
  DetailLevel,
  Difficulty
} from "@/features/resource-generation/types";
import { exportResourcePdf } from "@/pdf/generatePdf";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

function easierDifficulty(value: Difficulty): Difficulty {
  return value === "hard" ? "medium" : "easy";
}

function harderDifficulty(value: Difficulty): Difficulty {
  return value === "easy" ? "medium" : "hard";
}

function shorterDetail(value: DetailLevel): DetailLevel {
  return value === "detailed" ? "standard" : "short";
}

function longerDetail(value: DetailLevel): DetailLevel {
  return value === "short" ? "standard" : "detailed";
}

function formatTheme(theme: string) {
  return theme.replace(/_/g, " ");
}

export function ResourcePreviewScreen() {
  const {
    currentResource,
    draftInput,
    isGenerating,
    error,
    regenerateWith,
    saveCurrentResource
  } = useResourceStore();
  const {
    snapshot,
    submitApprovalRequest,
    isSaving: isEnterpriseSaving
  } = useEnterpriseStore();
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [reviewMessage, setReviewMessage] = useState<string>();
  useEnterpriseHydration();

  const paperLabel = useMemo(
    () =>
      `${snapshot.exportPolicy.defaultPaperSize.toUpperCase()} ${formatTheme(
        snapshot.exportPolicy.defaultPdfTheme
      )} PDF`,
    [snapshot.exportPolicy.defaultPaperSize, snapshot.exportPolicy.defaultPdfTheme]
  );

  async function save() {
    setIsSaving(true);
    await saveCurrentResource();
    setIsSaving(false);
    Alert.alert("Saved", "The resource was saved to local history.");
  }

  async function exportPdf() {
    if (!currentResource) {
      return;
    }

    setIsExporting(true);
    try {
      await exportResourcePdf(currentResource, {
        paperSize: snapshot.exportPolicy.defaultPaperSize,
        branding: snapshot.branding,
        exportPolicy: snapshot.exportPolicy
      });
    } catch {
      Alert.alert("Export failed", "Could not export this resource as a PDF.");
    } finally {
      setIsExporting(false);
    }
  }

  async function submitForReview() {
    if (!currentResource) {
      return;
    }

    await submitApprovalRequest({
      title: currentResource.title,
      resourceType: currentResource.input.resourceType,
      subject: currentResource.input.subject,
      resource: currentResource,
      organizationUnitId: snapshot.organizationUnits.find((unit) => unit.type === "school")?.id,
      reviewerNote: "Teacher submitted this generated resource for curriculum review.",
      riskFlags: [
        "Teacher review required before school-wide sharing",
        currentResource.answerKey?.length ? "Answer key included" : "No answer key attached",
        currentResource.input.colorMode === "black_white"
          ? "Black-and-white printable format"
          : "Color/visual format review"
      ]
    });
    setReviewMessage("Submitted to approval workflow.");
  }

  async function regenerate(patch = {}) {
    await regenerateWith(patch);
  }

  if (!currentResource) {
    return (
      <Screen contentStyle={styles.empty}>
        <BookOpen size={36} color={colors.primary} />
        <Text style={styles.emptyTitle}>No resource selected</Text>
        <Text style={styles.emptyText}>
          Create a new resource or open one from history.
        </Text>
        <PrimaryButton label="Create Resource" onPress={() => router.replace("/create")} />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.actionPanel}>
        <View style={styles.actionHeader}>
          <View>
            <Text style={styles.actionTitle}>Ready to review</Text>
            <Text style={styles.actionHint}>{paperLabel} with a separate answer key page.</Text>
          </View>
          {isGenerating ? <ActivityIndicator color={colors.primary} /> : null}
        </View>
        <EnterpriseStatusBanner />
        {error ? <Text style={styles.warning}>{error}</Text> : null}
        {reviewMessage ? <Text style={styles.success}>{reviewMessage}</Text> : null}
        <View style={styles.buttonGrid}>
          <PrimaryButton
            label={isExporting ? "Exporting..." : "Export PDF"}
            onPress={exportPdf}
            disabled={isExporting}
            icon={<ArrowDownToLine size={17} color="#ffffff" />}
            style={styles.gridButton}
          />
          <PrimaryButton
            label={isSaving ? "Saving..." : "Save"}
            variant="secondary"
            disabled={isSaving}
            onPress={save}
            icon={<Save size={17} color={colors.text} />}
            style={styles.gridButton}
          />
          <PrimaryButton
            label="Assign"
            variant="secondary"
            onPress={() => router.push("/assign-resource")}
            icon={<Send size={17} color={colors.text} />}
            style={styles.gridButton}
          />
          <PrimaryButton
            label={isEnterpriseSaving ? "Submitting..." : "Submit Review"}
            variant="secondary"
            disabled={isEnterpriseSaving}
            onPress={() => void submitForReview()}
            icon={<ClipboardCheck size={17} color={colors.text} />}
            style={styles.gridButton}
          />
        </View>
        <View style={styles.tuneGrid}>
          <PrimaryButton
            label="Regenerate"
            variant="ghost"
            onPress={() => regenerate()}
            icon={<RefreshCcw size={16} color={colors.primaryDark} />}
          />
          <PrimaryButton
            label="Make Easier"
            variant="secondary"
            onPress={() =>
              regenerate({ difficulty: easierDifficulty(draftInput.difficulty) })
            }
            icon={<SlidersHorizontal size={16} color={colors.text} />}
          />
          <PrimaryButton
            label="Make Harder"
            variant="secondary"
            onPress={() =>
              regenerate({ difficulty: harderDifficulty(draftInput.difficulty) })
            }
            icon={<SlidersHorizontal size={16} color={colors.text} />}
          />
          <PrimaryButton
            label="Shorter"
            variant="secondary"
            onPress={() =>
              regenerate({ detailLevel: shorterDetail(draftInput.detailLevel) })
            }
            icon={<SlidersHorizontal size={16} color={colors.text} />}
          />
          <PrimaryButton
            label="More Detailed"
            variant="secondary"
            onPress={() =>
              regenerate({ detailLevel: longerDetail(draftInput.detailLevel) })
            }
            icon={<SlidersHorizontal size={16} color={colors.text} />}
          />
        </View>
      </View>

      <GeneratedResourceView resource={currentResource} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  actionPanel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.lg
  },
  actionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  actionTitle: {
    ...typography.h3,
    color: colors.text
  },
  actionHint: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 3
  },
  warning: {
    ...typography.caption,
    color: colors.danger
  },
  success: {
    ...typography.caption,
    color: colors.success
  },
  buttonGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  gridButton: {
    flexGrow: 1,
    minWidth: "47%"
  },
  tuneGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  empty: {
    alignItems: "center",
    justifyContent: "center"
  },
  emptyTitle: {
    ...typography.h2,
    color: colors.text
  },
  emptyText: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center"
  }
});
