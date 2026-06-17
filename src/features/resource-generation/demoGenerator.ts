import { createId } from "@/utils/id";
import {
  GeneratedQuestion,
  GeneratedResource,
  ResourceInput
} from "./types";
import { labelForResourceType, labelForSubject } from "./options";
import { attachResourceGovernance } from "./resourceGovernance";

const teacherNote =
  "Teacher note: Please review the generated content and answer key before classroom use.";

function withDemoGovernance(resource: GeneratedResource): GeneratedResource {
  return attachResourceGovernance(resource, {
    modelProvider: "demo"
  });
}

function normalizeTitle(topic: string): string {
  return topic
    .replace(/^create\s+(a|an)\s+/i, "")
    .replace(/^(worksheet|quiz|vocabulary sheet|exit ticket)\s+(about|for)\s+/i, "")
    .trim()
    .replace(/[.!?]+$/, "")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function makeQuestions(input: ResourceInput): GeneratedQuestion[] {
  const title = normalizeTitle(input.topic);
  const base: GeneratedQuestion[] = [
    {
      number: 1,
      type: "multiple_choice",
      question: `Which statement best describes ${title.toLowerCase()}?`,
      options: [
        "It is a process with connected parts.",
        "It happens only once.",
        "It has no effect on daily life.",
        "It cannot be observed."
      ],
      answer: "It is a process with connected parts."
    },
    {
      number: 2,
      type: "short_answer",
      question: `Name one important idea from the resource about ${title.toLowerCase()}.`,
      answer: "Answers will vary, but should include a key idea from the passage."
    },
    {
      number: 3,
      type: "fill_blank",
      question: `A good explanation uses facts and clear examples to describe _____.`,
      answer: title
    },
    {
      number: 4,
      type: "true_false",
      question: `True or false: Learning vocabulary can help explain ${title.toLowerCase()} more clearly.`,
      answer: "True"
    },
    {
      number: 5,
      type: "short_answer",
      question: `Why might this topic matter in school or daily life?`,
      answer: "Answers should connect the topic to learning, observation, or daily life."
    }
  ];

  const extra = Array.from(
    { length: Math.max(0, input.questionCount - base.length) },
    (_, index) => {
      const number = index + base.length + 1;
      return {
        number,
        type: number % 2 === 0 ? "short_answer" : "multiple_choice",
        question:
          number % 2 === 0
            ? `Explain one detail that supports your understanding of ${title.toLowerCase()}.`
            : `Which choice is most connected to ${title.toLowerCase()}?`,
        options:
          number % 2 === 0
            ? []
            : ["A key term", "An unrelated fact", "A random opinion", "A copied sentence"],
        answer:
          number % 2 === 0
            ? "Answers should use a relevant detail from the resource."
            : "A key term"
      } satisfies GeneratedQuestion;
    }
  );

  return [...base, ...extra].slice(0, input.questionCount).map((question, index) => ({
    ...question,
    number: index + 1
  }));
}

export function createDemoResource(input: ResourceInput): GeneratedResource {
  const resourceType = labelForResourceType(input.resourceType);
  const subject = labelForSubject(input.subject);
  const title = normalizeTitle(input.topic) || resourceType;
  const questions = makeQuestions(input);

  if (input.resourceType === "flashcards") {
    const vocabulary = [
      {
        term: /water cycle/i.test(input.topic) ? "evaporation" : "key idea",
        definition: /water cycle/i.test(input.topic)
          ? "Liquid water changes into water vapor."
          : "An important point that explains the topic."
      },
      {
        term: /water cycle/i.test(input.topic) ? "condensation" : "evidence",
        definition: /water cycle/i.test(input.topic)
          ? "Water vapor cools and forms liquid droplets."
          : "A fact or detail that supports an answer."
      },
      {
        term: /water cycle/i.test(input.topic) ? "precipitation" : "summary",
        definition: /water cycle/i.test(input.topic)
          ? "Water falls from clouds as rain, snow, sleet, or hail."
          : "A short explanation of the most important information."
      },
      {
        term: /water cycle/i.test(input.topic) ? "collection" : "example",
        definition: /water cycle/i.test(input.topic)
          ? "Water gathers in oceans, lakes, rivers, and underground."
          : "A specific case that helps make an idea clear."
      }
    ];

    return withDemoGovernance({
      id: createId(),
      title: `${title} Flashcards`,
      subtitle: `${input.gradeLevel} ${subject} Review Cards`,
      gradeLevel: input.gradeLevel,
      subject,
      resourceType,
      teacherNote,
      studentInstructions:
        "Cut out the cards. Read each term, explain it aloud, then check the definition.",
      sections: [
        {
          heading: "Teacher Setup",
          items: [
            "Print on cardstock if available.",
            "Use cards for partner review or quick warmups.",
            "Ask students to add one example on the back of each card."
          ]
        }
      ],
      questions: [],
      vocabulary,
      answerKey: [],
      createdAt: new Date().toISOString(),
      input
    });
  }

  if (input.resourceType === "infographic") {
    return withDemoGovernance({
      id: createId(),
      title: /water cycle/i.test(input.topic) ? "The Water Cycle" : title,
      subtitle: `${input.gradeLevel} ${subject} Infographic Poster`,
      gradeLevel: input.gradeLevel,
      subject,
      resourceType,
      teacherNote,
      studentInstructions:
        "Review the poster panels. Use the key terms to explain the process in your own words.",
      sections: [
        {
          heading: "1. Big Idea",
          body:
            /water cycle/i.test(input.topic)
              ? "Water moves between Earth and the atmosphere in a repeating cycle."
              : `${title} can be explained through a few connected ideas.`
        },
        {
          heading: "2. Key Steps",
          items:
            /water cycle/i.test(input.topic)
              ? ["Evaporation", "Condensation", "Precipitation", "Collection"]
              : ["Observe", "Define", "Connect", "Explain"]
        },
        {
          heading: "3. Classroom Prompt",
          body: "Point to each panel and explain how it connects to the next one."
        }
      ],
      questions: [],
      vocabulary: [
        {
          term: "process",
          definition: "A series of connected steps."
        },
        {
          term: "cycle",
          definition: "A pattern that repeats."
        }
      ],
      answerKey: [],
      createdAt: new Date().toISOString(),
      input
    });
  }

  if (/water cycle/i.test(input.topic)) {
    const waterQuestions: GeneratedQuestion[] = [
      {
        number: 1,
        type: "multiple_choice",
        question: "What does evaporation mean?",
        options: [
          "Water changes into water vapor",
          "Clouds turn into rain",
          "Water freezes into ice",
          "Rain soaks into soil"
        ],
        answer: "Water changes into water vapor"
      },
      {
        number: 2,
        type: "short_answer",
        question: "How does the Sun help the water cycle?",
        answer: "The Sun warms water and helps it evaporate."
      },
      {
        number: 3,
        type: "fill_blank",
        question: "Water vapor cools and forms clouds during _____.",
        answer: "condensation"
      },
      {
        number: 4,
        type: "true_false",
        question: "True or false: Precipitation can be rain, snow, sleet, or hail.",
        answer: "True"
      },
      {
        number: 5,
        type: "short_answer",
        question: "What happens during collection?",
        answer: "Water gathers in places such as rivers, lakes, oceans, and groundwater."
      },
      {
        number: 6,
        type: "multiple_choice",
        question: "Which part of the water cycle makes clouds?",
        options: ["Condensation", "Collection", "Runoff", "Freezing"],
        answer: "Condensation"
      },
      {
        number: 7,
        type: "short_answer",
        question: "Why is the water cycle called a cycle?",
        answer: "Because water keeps moving through the same connected steps again and again."
      },
      {
        number: 8,
        type: "fill_blank",
        question: "When clouds become heavy, water falls to Earth as _____.",
        answer: "precipitation"
      },
      {
        number: 9,
        type: "multiple_choice",
        question: "Where can collected water be found?",
        options: ["Oceans", "Lakes", "Rivers", "All of these"],
        answer: "All of these"
      },
      {
        number: 10,
        type: "short_answer",
        question: "Draw or describe one path a drop of water might take.",
        answer: "Answers will vary but should include steps from the water cycle."
      }
    ];

    return withDemoGovernance({
      id: createId(),
      title: "The Water Cycle",
      subtitle: "Grade 4 Science Worksheet",
      gradeLevel: input.gradeLevel,
      subject,
      resourceType,
      teacherNote,
      studentInstructions:
        "Read the passage, review the vocabulary, and answer each question in complete sentences when needed.",
      sections: [
        {
          heading: "Reading Passage",
          body:
            "Water is always moving around Earth. The water cycle explains how water travels from oceans, lakes, rivers, and land into the air and back again. Heat from the Sun causes water to evaporate and become water vapor. As the vapor rises and cools, it condenses into tiny droplets that form clouds. When the droplets become heavy, they fall as precipitation. Water then collects in oceans, lakes, rivers, and underground, where the cycle can begin again."
        },
        {
          heading: "Quick Activity",
          items: [
            "Circle the vocabulary words in the passage.",
            "Underline one sentence that explains how clouds form.",
            "Draw arrows to show the order of the water cycle."
          ]
        }
      ],
      questions: waterQuestions.slice(0, input.questionCount),
      vocabulary: [
        {
          term: "evaporation",
          definition: "The process of liquid water changing into water vapor."
        },
        {
          term: "condensation",
          definition: "The process of water vapor cooling and forming liquid droplets."
        },
        {
          term: "precipitation",
          definition: "Water that falls from clouds as rain, snow, sleet, or hail."
        },
        {
          term: "collection",
          definition: "The step when water gathers in oceans, lakes, rivers, and the ground."
        }
      ],
      answerKey: input.includeAnswerKey
        ? waterQuestions.slice(0, input.questionCount).map((question) => ({
            number: question.number,
            answer: question.answer ?? "Answers will vary.",
            explanation: "Review for vocabulary accuracy and grade-level clarity."
          }))
        : [],
      createdAt: new Date().toISOString(),
      input
    });
  }

  return withDemoGovernance({
    id: createId(),
    title,
    subtitle: `${input.gradeLevel} ${subject} ${resourceType}`,
    gradeLevel: input.gradeLevel,
    subject,
    resourceType,
    teacherNote,
    studentInstructions:
      input.resourceType === "quiz"
        ? "Answer each question. Use complete sentences for short responses."
        : "Read each section carefully, then complete the activities.",
    sections: [
      {
        heading: "Teacher-Ready Overview",
        body: `${title} is introduced with age-appropriate language, clear vocabulary, and focused activities for ${input.gradeLevel}.`
      },
      {
        heading: "Learning Focus",
        items: [
          `Identify key ideas connected to ${title.toLowerCase()}.`,
          "Use academic vocabulary in context.",
          "Show understanding through short written responses."
        ]
      }
    ],
    questions,
    vocabulary: [
      {
        term: "key idea",
        definition: "An important point that helps explain the topic."
      },
      {
        term: "evidence",
        definition: "A detail or fact that supports an answer."
      },
      {
        term: "summary",
        definition: "A short explanation of the most important information."
      }
    ],
    answerKey: input.includeAnswerKey
      ? questions.map((question) => ({
          number: question.number,
          answer: question.answer ?? "Answers will vary.",
          explanation: "Accept answers that show accurate understanding."
        }))
      : [],
    createdAt: new Date().toISOString(),
    input
  });
}
