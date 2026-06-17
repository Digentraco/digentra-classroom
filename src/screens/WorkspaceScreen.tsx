import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import {
  Building2,
  GraduationCap,
  LibraryBig,
  ShieldCheck,
  UserRoundCog
} from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { Screen } from "@/components/Screen";
import { StatusPill } from "@/components/StatusPill";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { WorkspaceMode } from "@/features/enterprise/types";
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

export function WorkspaceScreen() {
  const { snapshot, mode, setMode } = useEnterpriseStore();
  useEnterpriseHydration();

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
  }
});
