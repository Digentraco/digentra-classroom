import { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { FileText, Image, Palette, Printer, ShieldCheck } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { SelectChip } from "@/components/SelectChip";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import {
  EnterprisePaperSize,
  EnterprisePdfTheme
} from "@/features/enterprise/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

const paperOptions: { label: string; value: EnterprisePaperSize }[] = [
  { label: "US Letter", value: "letter" },
  { label: "A4", value: "a4" }
];

const themeOptions: { label: string; value: EnterprisePdfTheme }[] = [
  { label: "Clean", value: "clean" },
  { label: "Kid-friendly", value: "kid_friendly" },
  { label: "Low-ink", value: "low_ink" }
];

const hexPattern = /^#[0-9a-f]{6}$/i;

interface BrandingDraft {
  displayName?: string;
  logoUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  footerNote?: string;
}

interface ExportPolicyDraft {
  defaultPaperSize?: EnterprisePaperSize;
  defaultPdfTheme?: EnterprisePdfTheme;
  forceSchoolBranding?: boolean;
  allowTeacherPdfThemeOverride?: boolean;
  includeTeacherReviewNote?: boolean;
  includeFooterNote?: boolean;
  watermarkLabel?: string;
}

function formatTheme(theme: EnterprisePdfTheme) {
  return theme.replace(/_/g, " ");
}

function safeSwatchColor(value: string) {
  return hexPattern.test(value) ? value : colors.surfaceMuted;
}

function BooleanPolicyControl({
  label,
  value,
  onChange
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.booleanRow}>
      <Text style={styles.booleanLabel}>{label}</Text>
      <View style={styles.booleanChips}>
        <SelectChip label="On" selected={value} onPress={() => onChange(true)} />
        <SelectChip label="Off" selected={!value} onPress={() => onChange(false)} />
      </View>
    </View>
  );
}

export function BrandingPolicyScreen() {
  const {
    snapshot,
    auditLog,
    updateBranding,
    updateExportPolicy,
    loadAuditLog,
    isSaving,
    error,
    clearError
  } = useEnterpriseStore();
  const [brandingDraft, setBrandingDraft] = useState<BrandingDraft>({});
  const [policyDraft, setPolicyDraft] = useState<ExportPolicyDraft>({});
  const [localError, setLocalError] = useState<string>();
  const [successMessage, setSuccessMessage] = useState<string>();

  useEnterpriseHydration();

  const branding = snapshot.branding;
  const exportPolicy = snapshot.exportPolicy;
  const brandingForm = {
    displayName: brandingDraft.displayName ?? branding.displayName,
    logoUrl: brandingDraft.logoUrl ?? branding.logoUrl ?? "",
    primaryColor: brandingDraft.primaryColor ?? branding.primaryColor,
    secondaryColor: brandingDraft.secondaryColor ?? branding.secondaryColor ?? "",
    accentColor: brandingDraft.accentColor ?? branding.accentColor ?? "",
    footerNote: brandingDraft.footerNote ?? branding.footerNote
  };
  const policyForm = {
    defaultPaperSize: policyDraft.defaultPaperSize ?? exportPolicy.defaultPaperSize,
    defaultPdfTheme: policyDraft.defaultPdfTheme ?? exportPolicy.defaultPdfTheme,
    forceSchoolBranding:
      policyDraft.forceSchoolBranding ?? exportPolicy.forceSchoolBranding,
    allowTeacherPdfThemeOverride:
      policyDraft.allowTeacherPdfThemeOverride ??
      exportPolicy.allowTeacherPdfThemeOverride,
    includeTeacherReviewNote:
      policyDraft.includeTeacherReviewNote ?? exportPolicy.includeTeacherReviewNote,
    includeFooterNote: policyDraft.includeFooterNote ?? exportPolicy.includeFooterNote,
    watermarkLabel: policyDraft.watermarkLabel ?? exportPolicy.watermarkLabel ?? ""
  };
  const brandingAuditEvents = useMemo(
    () =>
      auditLog
        .filter((entry) =>
          ["branding.updated", "export.policy.updated"].includes(entry.action)
        )
        .slice(0, 6),
    [auditLog]
  );

  async function saveBranding() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    const displayName = brandingForm.displayName.trim();
    const logoUrl = brandingForm.logoUrl.trim();
    const primaryColor = brandingForm.primaryColor.trim();
    const secondaryColor = brandingForm.secondaryColor.trim();
    const accentColor = brandingForm.accentColor.trim();
    const footerNote = brandingForm.footerNote.trim();

    if (displayName.length < 2) {
      setLocalError("School display name must be at least 2 characters.");
      return;
    }

    if (![primaryColor, secondaryColor, accentColor].filter(Boolean).every((value) => hexPattern.test(value))) {
      setLocalError("Brand colors must use #RRGGBB format.");
      return;
    }

    if (footerNote.length < 4) {
      setLocalError("Footer note must be at least 4 characters.");
      return;
    }

    await updateBranding({
      displayName,
      logoUrl: logoUrl || undefined,
      primaryColor,
      secondaryColor: secondaryColor || undefined,
      accentColor: accentColor || undefined,
      footerNote
    });
    await loadAuditLog();
    setBrandingDraft({});
    setSuccessMessage("School branding was saved.");
  }

  async function saveExportPolicy() {
    clearError();
    setLocalError(undefined);
    setSuccessMessage(undefined);

    await updateExportPolicy({
      ...policyForm,
      watermarkLabel: policyForm.watermarkLabel.trim() || undefined
    });
    await loadAuditLog();
    setPolicyDraft({});
    setSuccessMessage("PDF export policy was saved.");
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <Palette size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Branding & Export</Text>
        <Text style={styles.subtitle}>
          Manage school identity, white-label PDF rules, and print defaults for enterprise rollout.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      {localError || error || successMessage ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>{localError || error || successMessage}</Text>
        </View>
      ) : null}

      <View style={styles.metricGrid}>
        <MetricCard
          label="School brand"
          value={branding.displayName}
          helper="Tenant-level identity"
          icon={<Image size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Default paper"
          value={exportPolicy.defaultPaperSize.toUpperCase()}
          helper={`${formatTheme(exportPolicy.defaultPdfTheme)} PDF theme`}
          icon={<Printer size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Brand enforcement"
          value={exportPolicy.forceSchoolBranding ? "On" : "Off"}
          helper="White-label PDF header"
          icon={<ShieldCheck size={18} color={colors.primaryDark} />}
        />
        <MetricCard
          label="Teacher override"
          value={exportPolicy.allowTeacherPdfThemeOverride ? "On" : "Off"}
          helper="Theme choice in export flow"
          icon={<FileText size={18} color={colors.primaryDark} />}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Brand Identity</Text>
          <StatusPill label="White-label ready" tone="success" />
        </View>

        <View style={styles.inputGrid}>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>School display name</Text>
            <TextInput
              value={brandingForm.displayName}
              onChangeText={(value) =>
                setBrandingDraft((current) => ({ ...current, displayName: value }))
              }
              style={styles.input}
            />
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Logo URL</Text>
            <TextInput
              autoCapitalize="none"
              keyboardType="url"
              value={brandingForm.logoUrl}
              onChangeText={(value) =>
                setBrandingDraft((current) => ({ ...current, logoUrl: value }))
              }
              placeholder="https://school.edu/logo.png"
              placeholderTextColor={colors.textSoft}
              style={styles.input}
            />
          </View>
        </View>

        <View style={styles.inputGrid}>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Primary color</Text>
            <View style={styles.colorInputRow}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: safeSwatchColor(brandingForm.primaryColor) }
                ]}
              />
              <TextInput
                autoCapitalize="none"
                value={brandingForm.primaryColor}
                onChangeText={(value) =>
                  setBrandingDraft((current) => ({ ...current, primaryColor: value }))
                }
                style={[styles.input, styles.colorInput]}
              />
            </View>
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Secondary color</Text>
            <View style={styles.colorInputRow}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: safeSwatchColor(brandingForm.secondaryColor) }
                ]}
              />
              <TextInput
                autoCapitalize="none"
                value={brandingForm.secondaryColor}
                onChangeText={(value) =>
                  setBrandingDraft((current) => ({ ...current, secondaryColor: value }))
                }
                style={[styles.input, styles.colorInput]}
              />
            </View>
          </View>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Accent color</Text>
            <View style={styles.colorInputRow}>
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: safeSwatchColor(brandingForm.accentColor) }
                ]}
              />
              <TextInput
                autoCapitalize="none"
                value={brandingForm.accentColor}
                onChangeText={(value) =>
                  setBrandingDraft((current) => ({ ...current, accentColor: value }))
                }
                style={[styles.input, styles.colorInput]}
              />
            </View>
          </View>
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>PDF footer note</Text>
          <TextInput
            multiline
            value={brandingForm.footerNote}
            onChangeText={(value) =>
              setBrandingDraft((current) => ({ ...current, footerNote: value }))
            }
            style={[styles.input, styles.textArea]}
          />
        </View>

        <PrimaryButton
          label={isSaving ? "Saving..." : "Save Branding"}
          disabled={isSaving}
          onPress={saveBranding}
          icon={<Palette size={18} color="#ffffff" />}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>PDF Export Policy</Text>
          <StatusPill label={exportPolicy.updatedAt?.slice(0, 10) ?? "draft"} />
        </View>

        <Text style={styles.sectionLabel}>Default paper size</Text>
        <View style={styles.chipGroup}>
          {paperOptions.map((option) => (
            <SelectChip
              key={option.value}
              label={option.label}
              selected={policyForm.defaultPaperSize === option.value}
              onPress={() =>
                setPolicyDraft((current) => ({
                  ...current,
                  defaultPaperSize: option.value
                }))
              }
            />
          ))}
        </View>

        <Text style={styles.sectionLabel}>Default PDF theme</Text>
        <View style={styles.chipGroup}>
          {themeOptions.map((option) => (
            <SelectChip
              key={option.value}
              label={option.label}
              selected={policyForm.defaultPdfTheme === option.value}
              onPress={() =>
                setPolicyDraft((current) => ({
                  ...current,
                  defaultPdfTheme: option.value
                }))
              }
            />
          ))}
        </View>

        <BooleanPolicyControl
          label="Force school branding"
          value={policyForm.forceSchoolBranding}
          onChange={(value) =>
            setPolicyDraft((current) => ({ ...current, forceSchoolBranding: value }))
          }
        />
        <BooleanPolicyControl
          label="Allow teacher theme override"
          value={policyForm.allowTeacherPdfThemeOverride}
          onChange={(value) =>
            setPolicyDraft((current) => ({
              ...current,
              allowTeacherPdfThemeOverride: value
            }))
          }
        />
        <BooleanPolicyControl
          label="Include teacher review note"
          value={policyForm.includeTeacherReviewNote}
          onChange={(value) =>
            setPolicyDraft((current) => ({
              ...current,
              includeTeacherReviewNote: value
            }))
          }
        />
        <BooleanPolicyControl
          label="Include footer note"
          value={policyForm.includeFooterNote}
          onChange={(value) =>
            setPolicyDraft((current) => ({ ...current, includeFooterNote: value }))
          }
        />

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Watermark label</Text>
          <TextInput
            value={policyForm.watermarkLabel}
            onChangeText={(value) =>
              setPolicyDraft((current) => ({ ...current, watermarkLabel: value }))
            }
            placeholder="District-approved classroom resource"
            placeholderTextColor={colors.textSoft}
            style={styles.input}
          />
        </View>

        <PrimaryButton
          label={isSaving ? "Saving..." : "Save Export Policy"}
          disabled={isSaving}
          onPress={saveExportPolicy}
          icon={<Printer size={18} color="#ffffff" />}
        />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Print Preview Header</Text>
          <StatusPill label={policyForm.defaultPaperSize.toUpperCase()} />
        </View>
        <View style={[styles.preview, { borderColor: brandingForm.primaryColor }]}>
          <View style={styles.previewBrandRow}>
            <View
              style={[
                styles.previewLogo,
                { backgroundColor: safeSwatchColor(brandingForm.primaryColor) }
              ]}
            >
              <Text style={styles.previewLogoText}>
                {brandingForm.displayName
                  .split(" ")
                  .map((word) => word[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </Text>
            </View>
            <View style={styles.previewCopy}>
              <Text style={styles.previewSchool}>{brandingForm.displayName}</Text>
              <Text style={styles.previewMeta}>
                {formatTheme(policyForm.defaultPdfTheme)} export - {policyForm.watermarkLabel || "No watermark label"}
              </Text>
            </View>
          </View>
          <Text style={styles.previewTitle}>The Water Cycle</Text>
          <Text style={styles.previewFooter}>{brandingForm.footerNote}</Text>
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Branding Audit</Text>
          <StatusPill label={`${brandingAuditEvents.length} events`} />
        </View>
        {brandingAuditEvents.length ? (
          brandingAuditEvents.map((entry) => (
            <View key={entry.id} style={styles.auditRow}>
              <View style={styles.auditCopy}>
                <Text style={styles.rowTitle}>{entry.action.replace(/\./g, " ")}</Text>
                <Text style={styles.rowMeta}>
                  {entry.actorName} - {new Date(entry.createdAt).toLocaleString()}
                </Text>
              </View>
              <StatusPill label={entry.entityType.replace(/_/g, " ")} />
            </View>
          ))
        ) : (
          <Text style={styles.emptyText}>No branding changes recorded yet.</Text>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.sm
  },
  mark: {
    width: 48,
    height: 48,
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
  notice: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  noticeText: {
    ...typography.body,
    color: colors.text
  },
  metricGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md
  },
  panel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.lg
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  panelTitle: {
    ...typography.h3,
    color: colors.text
  },
  inputGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md
  },
  inputGroup: {
    minWidth: 230,
    flex: 1,
    gap: spacing.sm
  },
  inputLabel: {
    ...typography.label,
    color: colors.textMuted
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.background,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  textArea: {
    minHeight: 82,
    textAlignVertical: "top"
  },
  colorInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  colorInput: {
    flex: 1
  },
  swatch: {
    width: 40,
    height: 40,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8
  },
  sectionLabel: {
    ...typography.label,
    color: colors.textMuted
  },
  chipGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  booleanRow: {
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  booleanLabel: {
    ...typography.label,
    color: colors.text
  },
  booleanChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  preview: {
    gap: spacing.md,
    borderWidth: 2,
    borderRadius: 8,
    padding: spacing.lg,
    backgroundColor: colors.background
  },
  previewBrandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md
  },
  previewLogo: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8
  },
  previewLogoText: {
    ...typography.label,
    color: "#ffffff"
  },
  previewCopy: {
    flex: 1,
    gap: 2
  },
  previewSchool: {
    ...typography.h3,
    color: colors.text
  },
  previewMeta: {
    ...typography.caption,
    color: colors.textMuted,
    textTransform: "capitalize"
  },
  previewTitle: {
    ...typography.h2,
    color: colors.text
  },
  previewFooter: {
    ...typography.caption,
    color: colors.textMuted
  },
  auditRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md
  },
  auditCopy: {
    flex: 1,
    gap: 2
  },
  rowTitle: {
    ...typography.label,
    color: colors.text,
    textTransform: "capitalize"
  },
  rowMeta: {
    ...typography.caption,
    color: colors.textMuted
  },
  emptyText: {
    ...typography.body,
    color: colors.textMuted
  }
});
