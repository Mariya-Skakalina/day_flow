export type LeisureStatus = "unwatched" | "planned" | "watching" | "watched" | "dropped" | "awaiting";
export type LeisureFormat = "" | "drama" | "vertical" | "series" | "movie" | "anime" | "other";

export type LeisureItem = {
  id: number;
  title: string;
  alternative_names: string[];
  cover_url: string | null;
  format: LeisureFormat;
  format_label: string;
  country: string;
  release_year: number | null;
  description: string;
  status: LeisureStatus;
  status_label: string;
  total_episodes: number | null;
  current_episode: number | null;
  rating: number | null;
  watch_links: string[];
  tags: string[];
  comment: string;
  is_favorite: boolean;
  created_at: string;
  updated_at: string;
};

export type LeisureRecommendation = LeisureItem & { matching_count: number; common_tags: string[] };
export type LeisureTag = { id: number; name: string; created_at: string };

export const STATUSES: { value: LeisureStatus; label: string }[] = [
  { value: "unwatched", label: "Не просмотрено" },
  { value: "planned", label: "В планах" },
  { value: "watching", label: "Смотрю" },
  { value: "watched", label: "Просмотрено" },
  { value: "dropped", label: "Брошено" },
  { value: "awaiting", label: "Ожидаю продолжения" }
];

export const FORMATS: { value: LeisureFormat; label: string }[] = [
  { value: "", label: "Не указан" },
  { value: "drama", label: "Дорама" },
  { value: "vertical", label: "Вертикалка" },
  { value: "series", label: "Сериал" },
  { value: "movie", label: "Фильм" },
  { value: "anime", label: "Аниме" },
  { value: "other", label: "Другое" }
];

export function mediaUrl(value: string | null) {
  return value || "";
}

export function lines(value: string) {
  return value.split(/\n|,/).map((part) => part.trim()).filter(Boolean);
}
