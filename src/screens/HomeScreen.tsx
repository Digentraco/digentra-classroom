import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  BookOpenCheck,
  Building2,
  Clock,
  FilePlus2,
  History,
  Settings,
  ShieldCheck
} from "lucide-react-native";
import { APP_NAME } from "@/config/appConfig";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Screen } from "@/components/Screen";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import { formatDateTime } from "@/utils/date";

const quickTypes = ["Worksheet", "Quiz", "Vocabulary", "Exit Ticket"];

export function HomeScreen() {
  const { history, loadHistory, selectFromHistory } = useResourceStore();

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <Screen>
      <View style={styles.hero}>
        <View style={styles.logoRow}>
          <View style={styles.logoMark}>
            <BookOpenCheck size={22} color={colors.primaryDark} />
          </View>
          <Text style={styles.appName}>{APP_NAME}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/settings")}
            style={styles.iconButton}
          >
            <Settings size={19} color={colors.textMuted} />
          </Pressable>
        </View>
        <Text style={styles.heading}>Create printable teaching resources in minutes.</Text>
        <Text style={styles.subheading}>
          Guided options, structured output, and clean PDFs for classroom use.
        </Text>
        <View style={styles.ctaRow}>
          <PrimaryButton
            label="Create Resource"
            onPress={() => router.push("/create")}
            icon={<FilePlus2 size={18} color="#ffffff" />}
            style={styles.cta}
          />
          <PrimaryButton
            label="Recent"
            variant="secondary"
            onPress={() => router.push("/history")}
            icon={<History size={18} color={colors.text} />}
            style={styles.ctaSecondary}
          />
        </View>
      </View>

      <View style={styles.quickGrid}>
        {quickTypes.map((type) => (
          <View key={type} style={styles.quickCard}>
            <Text style={styles.quickLabel}>{type}</Text>
          </View>
        ))}
      </View>

      <View style={styles.enterprisePanel}>
        <View style={styles.enterpriseHeader}>
          <View>
            <Text style={styles.sectionTitle}>Enterprise Workspace</Text>
            <Text style={styles.sectionHint}>Modes, school controls, approvals, and analytics</Text>
          </View>
          <ShieldCheck size={18} color={colors.primaryDark} />
        </View>
        <View style={styles.enterpriseActions}>
          <PrimaryButton
            label="Workspace"
            onPress={() => router.push("/workspace")}
            icon={<Building2 size={17} color="#ffffff" />}
            style={styles.enterpriseButton}
          />
          <PrimaryButton
            label="School Console"
            variant="secondary"
            onPress={() => router.push("/school")}
            style={styles.enterpriseButton}
          />
        </View>
      </View>

      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.sectionTitle}>Recent Resources</Text>
          <Text style={styles.sectionHint}>Saved locally on this device</Text>
        </View>
        <Clock size={18} color={colors.textMuted} />
      </View>

      {history.length ? (
        <View style={styles.recentList}>
          {history.slice(0, 4).map((resource) => (
            <Pressable
              key={resource.id}
              accessibilityRole="button"
              onPress={() => {
                selectFromHistory(resource.id);
                router.push("/preview");
              }}
              style={styles.recentItem}
            >
              <View style={styles.recentCopy}>
                <Text style={styles.recentTitle}>{resource.title}</Text>
                <Text style={styles.recentMeta}>
                  {resource.resourceType} · {formatDateTime(resource.createdAt)}
                </Text>
              </View>
              <Text style={styles.openText}>Open</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No resources yet</Text>
          <Text style={styles.emptyText}>
            Start with the Grade 4 water cycle worksheet demo.
          </Text>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.lg
  },
  logoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  logoMark: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  appName: {
    ...typography.h3,
    flex: 1,
    color: colors.text
  },
  iconButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface
  },
  heading: {
    ...typography.h1,
    color: colors.text
  },
  subheading: {
    ...typography.body,
    color: colors.textMuted
  },
  ctaRow: {
    flexDirection: "row",
    gap: spacing.sm
  },
  cta: {
    flex: 1.4
  },
  ctaSecondary: {
    flex: 1
  },
  quickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  quickCard: {
    width: "48%",
    minHeight: 70,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  quickLabel: {
    ...typography.label,
    color: colors.text
  },
  enterprisePanel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  enterpriseHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  enterpriseActions: {
    flexDirection: "row",
    gap: spacing.sm
  },
  enterpriseButton: {
    flex: 1
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  sectionTitle: {
    ...typography.h3,
    color: colors.text
  },
  sectionHint: {
    ...typography.caption,
    color: colors.textMuted
  },
  recentList: {
    gap: spacing.sm
  },
  recentItem: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  recentCopy: {
    flex: 1,
    gap: 3
  },
  recentTitle: {
    ...typography.label,
    color: colors.text
  },
  recentMeta: {
    ...typography.caption,
    color: colors.textMuted
  },
  openText: {
    ...typography.label,
    color: colors.primaryDark
  },
  empty: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.lg
  },
  emptyTitle: {
    ...typography.h3,
    color: colors.text
  },
  emptyText: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.xs
  }
});
