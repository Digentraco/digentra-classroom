import { StyleSheet, Text } from "react-native";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

interface StatusPillProps {
  label: string;
  tone?: "neutral" | "success" | "warning" | "danger";
}

export function StatusPill({ label, tone = "neutral" }: StatusPillProps) {
  return <Text style={[styles.pill, styles[tone]]}>{label}</Text>;
}

const styles = StyleSheet.create({
  pill: {
    ...typography.caption,
    alignSelf: "flex-start",
    flexShrink: 0,
    borderRadius: 8,
    overflow: "hidden",
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    textAlign: "center"
  },
  neutral: {
    color: colors.textMuted,
    backgroundColor: colors.surfaceMuted
  },
  success: {
    color: colors.success,
    backgroundColor: "#eaf7ed"
  },
  warning: {
    color: "#8a5a00",
    backgroundColor: colors.amberSoft
  },
  danger: {
    color: colors.danger,
    backgroundColor: colors.dangerSoft
  }
});
