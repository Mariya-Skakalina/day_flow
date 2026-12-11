import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import CalendarPage from "./calendar/page";
import FlashcardsPage from "./flashcards/page";
import GoalsPage from "./goals/page";
import LibraryPage from "./library/page";
import LeisurePage from "./leisure/page";
import MyDayPage from "./my-day/page";
import NotesPage from "./notes/page";
import ShoppingPage from "./shopping/page";
import StatisticsPage from "./statistics/page";

vi.mock("@/lib/api", () => ({ api: vi.fn().mockImplementation((path: string) => path.startsWith("/api/statistics/") ? Promise.resolve({
  period: { start: "2026-11-18", end: "2026-11-24", days: 7 },
  summary: { completed_tasks: 0, plan_progress: null, planned_total: 0, planned_completed: 0, active_days: 0, completed_goals: 0 },
  activity: { granularity: "day", buckets: [] }, calendar: [],
  goals: { active: [], completed: [], completed_subtasks: [] }, habits: []
}) : Promise.resolve([])), errorMessage: () => "Ошибка" }));

describe("разделы DayFlow", () => {
  afterEach(cleanup);

  const pages = [
    ["Мой день", MyDayPage], ["Цели", GoalsPage], ["Календарь", CalendarPage],
    ["Заметки", NotesPage], ["Покупки", ShoppingPage], ["Библиотека", LibraryPage], ["Карточки", FlashcardsPage], ["Мой отдых", LeisurePage], ["Статистика", StatisticsPage]
  ] as const;

  for (const [title, Page] of pages) {
    it(`рендерит страницу «${title}»`, () => {
      render(<Page/>);
      expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    });
  }

});
