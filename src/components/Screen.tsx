import { PropsWithChildren } from "react";
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle
} from "react-native";
import { colors } from "@/theme/colors";

const horizontalPadding = 18;

interface ScreenProps extends PropsWithChildren {
  scroll?: boolean;
  contentStyle?: ViewStyle;
}

export function Screen({ children, scroll = true, contentStyle }: ScreenProps) {
  const { width } = useWindowDimensions();
  const contentWidth = Math.max(0, width - horizontalPadding * 4);
  const responsiveContentStyle: ViewStyle = {
    width: contentWidth,
    maxWidth: contentWidth
  };

  if (!scroll) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={[styles.content, responsiveContentStyle, contentStyle]}>{children}</View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={[styles.content, responsiveContentStyle, contentStyle]}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background
  },
  content: {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    alignSelf: "stretch",
    flexShrink: 1,
    gap: 18,
    padding: horizontalPadding,
    paddingBottom: 34
  }
});
