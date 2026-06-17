import { StyleSheet, Text, View } from "react-native";
import { GeneratedQuestion } from "@/features/resource-generation/types";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";

interface QuestionListProps {
  questions?: GeneratedQuestion[];
  showAnswers?: boolean;
}

export function QuestionList({ questions = [], showAnswers }: QuestionListProps) {
  if (!questions.length) {
    return null;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Questions</Text>
      {questions.map((question) => (
        <View key={question.number} style={styles.question}>
          <Text style={styles.questionText}>
            {question.number}. {question.question}
          </Text>
          {question.options?.length ? (
            <View style={styles.options}>
              {question.options.map((option, index) => (
                <Text key={option} style={styles.option}>
                  {String.fromCharCode(65 + index)}. {option}
                </Text>
              ))}
            </View>
          ) : null}
          {showAnswers && question.answer ? (
            <Text style={styles.answer}>Answer: {question.answer}</Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md
  },
  heading: {
    ...typography.h3,
    color: colors.text
  },
  question: {
    gap: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.md
  },
  questionText: {
    ...typography.body,
    color: colors.text
  },
  options: {
    gap: 5,
    paddingLeft: spacing.md
  },
  option: {
    ...typography.caption,
    color: colors.textMuted
  },
  answer: {
    ...typography.caption,
    color: colors.primaryDark
  }
});

