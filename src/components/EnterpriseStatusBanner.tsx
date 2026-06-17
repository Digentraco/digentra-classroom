import { Pressable, StyleSheet, Text, View } from "react-native";
import { RefreshCw } from "lucide-react-native";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

export function EnterpriseStatusBanner() {
  const { error, isHydrating, isSaving, hydrate, clearError } = useEnterpriseStore();

  if (!error && !isHydrating && !isSaving) {
    return null;
  }

  return (
    <View style={[styles.banner, error ? styles.error : styles.syncing]}>
      <View style={styles.copy}>
        <Text style={styles.title}>{error ? "Enterprise Sync Issue" : "Syncing Workspace"}</Text>
        <Text style={styles.body}>
          {error || "Updating school data, permissions, and review state."}
        </Text>
      </View>
      {error ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            clearError();
            void hydrate();
          }}
          style={styles.iconButton}
        >
          <RefreshCw size={17} color={colors.primaryDark} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  }
});
