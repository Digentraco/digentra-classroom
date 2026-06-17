import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronDown, ChevronRight, KeyRound } from "lucide-react-native";
import { GeneratedAnswerKeyItem } from "@/features/resource-generation/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

interface AnswerKeyViewProps {
  answerKey?: GeneratedAnswerKeyItem[];
  collapsedByDefault?: boolean;
}

export function AnswerKeyView({
  answerKey = [],
  collapsedByDefault = true
}: AnswerKeyViewProps) {
  const [collapsed, setCollapsed] = useState(collapsedByDefault);

  if (!answerKey.length) {
    return null;
  }

  const Chevron = collapsed ? ChevronRight : ChevronDown;

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
        onPress={() => setCollapsed((value) => !value)}
        style={styles.header}
      >
        <View style={styles.headerLeft}>
          <KeyRound size={18} color={colors.primaryDark} />
          <Text style={styles.heading}>Answer Key</Text>
        </View>
        <Chevron size={18} color={colors.textMuted} />
      </Pressable>
      {!collapsed ? (
        <View style={styles.items}>
          {answerKey.map((item) => (
            <View key={item.number} style={styles.item}>
              <Text style={styles.answer}>
                {item.number}. {item.answer}
              </Text>
              {item.explanation ? (
                <Text style={styles.explanation}>{item.explanation}</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface
  },
  header: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  heading: {
    ...typography.h3,
    color: colors.text
  },
  items: {
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: spacing.md
  },
  item: {
    gap: 3
  },
  answer: {
    ...typography.body,
    color: colors.text
  },
  explanation: {
    ...typography.caption,
    color: colors.textMuted
  }
});

