import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Search } from "lucide-react-native";
import { Screen } from "@/components/Screen";
import { ChipGroup } from "@/components/SelectChip";
import {
  resourceTypeOptions
} from "@/features/resource-generation/options";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import { ResourceOption, ResourceType } from "@/features/resource-generation/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { formatDateTime } from "@/utils/date";

type FilterType = "all" | ResourceType;

const filterOptions: ResourceOption<FilterType>[] = [
  { label: "All", value: "all" },
  ...resourceTypeOptions
    .filter((option) => !option.comingSoon)
    .map((option) => ({
      label: option.label,
      value: option.value
    }))
];

export function HistoryScreen() {
  const { history, loadHistory, selectFromHistory } = useResourceStore();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterType>("all");

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const filteredHistory = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return history.filter((resource) => {
      const matchesFilter =
        filter === "all" || resource.input.resourceType === filter;
      const matchesQuery =
        !normalized ||
        resource.title.toLowerCase().includes(normalized) ||
        resource.input.topic.toLowerCase().includes(normalized);
      return matchesFilter && matchesQuery;
    });
  }, [filter, history, query]);

  return (
    <Screen>
      <View>
        <Text style={styles.title}>Saved Resources</Text>
        <Text style={styles.subtitle}>
          Enterprise resource library synced from your workspace and cached on this device.
        </Text>
      </View>

      <View style={styles.searchBox}>
        <Search size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search title or topic"
          placeholderTextColor={colors.textSoft}
          style={styles.searchInput}
        />
      </View>

      <ChipGroup options={filterOptions} value={filter} onChange={setFilter} />

      {filteredHistory.length ? (
        <View style={styles.list}>
          {filteredHistory.map((resource) => (
            <Pressable
              key={resource.id}
              accessibilityRole="button"
              onPress={() => {
                selectFromHistory(resource.id);
                router.push("/preview");
              }}
              style={styles.item}
            >
              <View style={styles.itemHeader}>
                <Text style={styles.itemTitle}>{resource.title}</Text>
                <Text style={styles.itemType}>{resource.resourceType}</Text>
              </View>
              <Text style={styles.itemMeta}>
                {resource.gradeLevel} - {resource.subject} -{" "}
                {formatDateTime(resource.createdAt)}
              </Text>
              <Text numberOfLines={2} style={styles.itemTopic}>
                {resource.input.topic}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No matches</Text>
          <Text style={styles.emptyText}>
            Saved worksheets, quizzes, vocabulary sheets, and exit tickets will appear here.
          </Text>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typography.h1,
    color: colors.text
  },
  subtitle: {
    ...typography.body,
    color: colors.textMuted,
    marginTop: spacing.xs
  },
  searchBox: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md
  },
  searchInput: {
    ...typography.body,
    flex: 1,
    color: colors.text,
    paddingVertical: spacing.sm
  },
  list: {
    gap: spacing.sm
  },
  item: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  itemHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md
  },
  itemTitle: {
    ...typography.h3,
    flex: 1,
    color: colors.text
  },
  itemType: {
    ...typography.caption,
    color: colors.primaryDark,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 8,
    overflow: "hidden",
    paddingHorizontal: spacing.sm,
    paddingVertical: 3
  },
  itemMeta: {
    ...typography.caption,
    color: colors.textMuted
  },
  itemTopic: {
    ...typography.body,
    color: colors.text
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
