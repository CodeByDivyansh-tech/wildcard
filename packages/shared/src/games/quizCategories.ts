/** Quiz category names, kept apart from the question bank so screens can show them without loading the questions. */
export type QuizCategory = "cricket" | "bollywood" | "gk" | "science" | "tech" | "culture";

export const QUIZ_CATEGORIES: Record<QuizCategory, string> = {
  cricket: "Cricket",
  bollywood: "Bollywood",
  gk: "General knowledge",
  science: "Science",
  tech: "Technology",
  culture: "Indian culture",
};
