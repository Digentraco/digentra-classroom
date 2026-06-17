import { StyleSheet, Text, View } from "react-native";
import { Activity, BarChart3 } from "lucide-react-native";
import { EnterpriseStatusBanner } from "@/components/EnterpriseStatusBanner";
import { MetricCard } from "@/components/MetricCard";
import { Screen } from "@/components/Screen";
import { useEnterpriseStore } from "@/features/enterprise/enterpriseStore";
import { useEnterpriseHydration } from "@/features/enterprise/useEnterpriseHydration";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { titleCase } from "@/utils/format";

export function AnalyticsScreen() {
  const { snapshot } = useEnterpriseStore();
  const { analytics } = snapshot;
  useEnterpriseHydration();

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.mark}>
          <BarChart3 size={24} color={colors.primaryDark} />
        </View>
        <Text style={styles.title}>Usage Analytics</Text>
        <Text style={styles.subtitle}>
          Operational visibility for generation volume, exports, active users, and review queues.
        </Text>
      </View>

      <EnterpriseStatusBanner />

      <View style={styles.metricGrid}>
        <MetricCard label="Generated" value={analytics.resourcesGeneratedThisMonth} helper="This month" />
        <MetricCard label="PDF exports" value={analytics.pdfExportsThisMonth} helper="Print-ready handoffs" />
        <MetricCard label="Teachers" value={analytics.activeTeachers} helper="Active this month" />
        <MetricCard label="Students" value={analytics.activeStudents} helper="Roster-linked" />
      </View>

      <View style={styles.panel}>
        <View style={styles.panelHeader}>
          <Text style={styles.panelTitle}>Resource Mix</Text>
          <Activity size={18} color={colors.textMuted} />
        </View>
        {analytics.byResourceType.map((item) => {
          const max = Math.max(...analytics.byResourceType.map((entry) => entry.count));
          return (
            <View key={item.resourceType} style={styles.barRow}>
              <Text style={styles.barLabel}>{titleCase(item.resourceType)}</Text>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { width: `${(item.count / max) * 100}%` }]} />
              </View>
              <Text style={styles.barValue}>{item.count}</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Performance</Text>
        <Text style={styles.body}>
          Average generation time is {analytics.averageGenerationSeconds}s. Approval queue currently has{" "}
          {analytics.approvalQueueCount} pending item(s).
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.sm },
  mark: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: colors.primarySoft
  },
  title: { ...typography.h1, color: colors.text },
  subtitle: { ...typography.body, color: colors.textMuted },
  metricGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  panel: {
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: spacing.md
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  panelTitle: { ...typography.h3, color: colors.text },
  barRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm
  },
  barLabel: { ...typography.caption, width: 92, color: colors.text },
  barTrack: {
    flex: 1,
    height: 10,
    borderRadius: 8,
    backgroundColor: colors.surfaceMuted,
    overflow: "hidden"
  },
  barFill: {
    height: "100%",
    borderRadius: 8,
    backgroundColor: colors.primary
  },
  barValue: { ...typography.caption, width: 28, textAlign: "right", color: colors.textMuted },
  body: { ...typography.body, color: colors.text }
});
