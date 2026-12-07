export type CardStatus = "learning" | "review" | "archived";
export type TrainingMode = "to_target" | "to_russian" | "image" | "mixed";

export type LanguageFolder = {
  id: number; name: string; total_count: number; learning_count: number; review_count: number; archived_count: number;
  created_at: string; updated_at: string;
};

export type LanguageCard = {
  id: number; folder: number; term: string; translation: string; alternative_translations: string[]; alternative_terms: string[];
  image_url: string | null; pronunciation: string; example: string; comment: string; status: CardStatus; status_label: string;
  created_at: string; updated_at: string;
};

export type TrainingTask = {
  session_id: number; index: number; total: number; card_id: number; task_type: TrainingMode;
  instruction: string; prompt: string; image_url: string | null;
};

export type TrainingAnswer = {
  id: number; card: number | null; card_term: string; card_translation: string; task_type: TrainingMode;
  user_answer: string; correct_answer: string; is_correct: boolean; is_skipped: boolean; answered_at: string;
};

export type TrainingSession = {
  id: number; folder: number; source_status: CardStatus; mode: TrainingMode; current_index: number; total: number;
  correct_count: number; incorrect_count: number; skipped_count: number; answers: TrainingAnswer[]; created_at: string; completed_at: string | null;
};

export const STATUS_LABELS: Record<CardStatus, string> = { learning: "Изучаю", review: "Повторяю", archived: "Архив" };
export const TRAINING_MODES: { value: TrainingMode; label: string; description: string }[] = [
  { value: "to_target", label: "На изучаемый язык", description: "По русскому переводу написать слово" },
  { value: "to_russian", label: "На русский язык", description: "Перевести иностранное слово" },
  { value: "image", label: "По изображению", description: "Только карточки с изображением" },
  { value: "mixed", label: "Смешанная", description: "Случайное сочетание доступных заданий" }
];

export function splitVariants(value: string) {
  return value.split(/\n|,/).map((part) => part.trim()).filter(Boolean);
}
