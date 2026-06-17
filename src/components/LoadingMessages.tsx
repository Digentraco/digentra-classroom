import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { colors } from "@/theme/colors";
import { typography } from "@/theme/typography";

const messages = [
  "Building your classroom-ready resource...",
  "Structuring questions...",
  "Preparing printable layout...",
  "Checking the answer key...",
  "Organizing the teacher preview..."
];

export function LoadingMessages() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setIndex((current) => (current + 1) % messages.length);
    }, 1400);

    return () => clearInterval(interval);
  }, []);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.message}>{messages[index]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
    padding: 32
  },
  message: {
    ...typography.h3,
    textAlign: "center",
    color: colors.text
  }
});

