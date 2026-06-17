import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  ClipboardList,
  FileQuestion,
  Layers,
  ListChecks,
  Megaphone,
  Type
} from "lucide-react-native";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { ResourceOption, ResourceType } from "@/features/resource-generation/types";

const iconMap = {
  worksheet: ClipboardList,
  quiz: FileQuestion,
  flashcards: Layers,
  vocabulary: Type,
  exit_ticket: ListChecks,
  infographic: Megaphone
};

interface ResourceTypeCardProps {
  option: ResourceOption<ResourceType>;
  selected: boolean;
  onPress: () => void;
}

export function ResourceTypeCard({
  option,
  selected,
  onPress
}: ResourceTypeCardProps) {
  const Icon = iconMap[option.value];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: option.comingSoon }}
      disabled={option.comingSoon}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        selected && styles.selected,
        option.comingSoon && styles.disabled,
        pressed && !option.comingSoon && styles.pressed
      ]}
    >
      <View style={[styles.iconWrap, selected && styles.iconSelected]}>
        <Icon size={20} color={selected ? colors.primaryDark : colors.textMuted} />
      </View>
      {option.comingSoon ? <Text style={styles.soon}>Soon</Text> : null}
      <View style={styles.copy}>
        <Text style={[styles.title, selected && styles.selectedText]}>
          {option.label}
        </Text>
        <Text style={styles.description}>{option.description}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "48%",
    minHeight: 132,
    justifyContent: "space-between",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md,
    position: "relative"
  },
  selected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  disabled: {
    opacity: 0.62
  },
  pressed: {
    transform: [{ translateY: 1 }]
  },
  iconWrap: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted
  },
  iconSelected: {
    backgroundColor: colors.surface
  },
  copy: {
    gap: 5
  },
  title: {
    ...typography.h3,
    color: colors.text,
    paddingRight: 32
  },
  selectedText: {
    color: colors.primaryDark
  },
  description: {
    ...typography.caption,
    color: colors.textMuted
  },
  soon: {
    ...typography.caption,
    color: colors.primaryDark,
    backgroundColor: colors.surface,
    borderRadius: 8,
    overflow: "hidden",
    position: "absolute",
    right: spacing.sm,
    top: spacing.sm,
    paddingHorizontal: 7,
    paddingVertical: 2
  }
});
