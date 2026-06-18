import { ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ViewStyle
} from "react-native";
import { Check } from "lucide-react-native";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { ResourceOption } from "@/features/resource-generation/types";

interface SelectChipProps {
  label: string;
  accessibilityLabel?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  icon?: ReactNode;
  style?: ViewStyle;
}

export function SelectChip({
  label,
  accessibilityLabel,
  selected,
  disabled,
  onPress,
  icon,
  style
}: SelectChipProps) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.selected,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        style
      ]}
    >
      {icon}
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          selected && styles.selectedLabel,
          disabled && styles.disabledLabel
        ]}
      >
        {label}
      </Text>
      {selected ? <Check size={14} color={colors.primaryDark} /> : null}
    </Pressable>
  );
}

interface ChipGroupProps<T extends string> {
  options: ResourceOption<T>[];
  value: T;
  onChange: (value: T) => void;
  horizontal?: boolean;
}

export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  horizontal = true
}: ChipGroupProps<T>) {
  const content = (
    <View style={styles.group}>
      {options.map((option) => (
        <SelectChip
          key={option.value}
          label={option.label}
          selected={option.value === value}
          disabled={option.comingSoon}
          onPress={() => onChange(option.value)}
        />
      ))}
    </View>
  );

  if (!horizontal) {
    return content;
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.scrollContent}
    >
      {content}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingRight: spacing.lg
  },
  group: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm
  },
  chip: {
    minHeight: 38,
    maxWidth: 240,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm
  },
  selected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  disabled: {
    opacity: 0.55
  },
  pressed: {
    transform: [{ translateY: 1 }]
  },
  label: {
    ...typography.label,
    color: colors.textMuted
  },
  selectedLabel: {
    color: colors.primaryDark
  },
  disabledLabel: {
    color: colors.textSoft
  }
});
