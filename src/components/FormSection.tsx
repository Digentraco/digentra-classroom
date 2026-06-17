import { PropsWithChildren } from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

interface FormSectionProps extends PropsWithChildren {
  title: string;
  hint?: string;
}

export function FormSection({ title, hint, children }: FormSectionProps) {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md
  },
  header: {
    gap: 2
  },
  title: {
    ...typography.h3,
    color: colors.text
  },
  hint: {
    ...typography.caption,
    color: colors.textMuted
  }
});

