import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { LoadingMessages } from "@/components/LoadingMessages";
import { Screen } from "@/components/Screen";
import { useResourceStore } from "@/features/resource-generation/resourceStore";
import { colors } from "@/theme/colors";
import { typography } from "@/theme/typography";

export function GeneratingScreen() {
  const hasStarted = useRef(false);
  const generateFromDraft = useResourceStore((state) => state.generateFromDraft);

  useEffect(() => {
    if (hasStarted.current) {
      return;
    }

    hasStarted.current = true;
    generateFromDraft().finally(() => {
      router.replace("/preview");
    });
  }, [generateFromDraft]);

  return (
    <Screen scroll={false} contentStyle={styles.content}>
      <View style={styles.panel}>
        <LoadingMessages />
        <Text style={styles.note}>
          The app is turning structured teacher inputs into a printable resource.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    justifyContent: "center"
  },
  panel: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    padding: 12
  },
  note: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    paddingBottom: 18
  }
});

