import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StatisticsWorkspace } from "./StatisticsWorkspace";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  errorMessage: (error: unknown) => error instanceof Error ? error.message : "Ошибка получения статистики"
}));

const data = {
  period: { start: "2026-11-18", end: "2026-11-24", days: 7 },
  summary: { completed_tasks: 2, plan_progress: 75, planned_total: 4, planned_completed: 3, active_days: 1, completed_goals: 1 },
  activity: { granularity: "day", buckets: [
    { start: "2026-11-23", end: "2026-11-23", count: 0, cumulative: 0, items: [] },
    { start: "2026-11-24", end: "2026-11-24", count: 2, cumulative: 2, items: [
      { id: 1, kind: "task", title: "Подготовить отчёт", goal_title: null, completed_on: "2026-11-24" },
      { id: 2, kind: "task", title: "Ежедневная прогулка", goal_title: null, completed_on: "2026-11-24" }
    ] }
  ] },
  calendar: [
    { date: "2026-11-23", total: 0, completed: 0, progress: null },
    { date: "2026-11-24", total: 4, completed: 3, progress: 75 }
  ],
  goals: {
    active: [{ id: 4, title: "Выучить испанский", completed_count: 2, total_count: 4, progress: 50 }],
    completed: [{ event_id: 8, goal_id: 3, title: "Запустить проект", completed_on: "2026-11-24" }],
    completed_subtasks: [{ id: 2, goal_id: 4, goal_title: "Выучить испанский", title: "Первый урок", completed_on: "2026-11-24" }]
  },
  habits: [{ id: 7, title: "Пить воду", completed_days: 2, applicable_days: 3, progress: 67, days: [
    { date: "2026-11-22", completed: true }, { date: "2026-11-23", completed: false }, { date: "2026-11-24", completed: true }
  ] }]
};

describe("StatisticsWorkspace", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-24T12:00:00+03:00"));
    apiMock.mockReset().mockResolvedValue(data);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("загружает последние семь дней и показывает реальные показатели", async () => {
    render(<StatisticsWorkspace/>);
    await screen.findByText("75%");
    expect(apiMock).toHaveBeenCalledWith("/api/statistics/overview/?start=2026-11-18&end=2026-11-24");
    expect(screen.getByText("2 из 4 подзадач")).toBeTruthy();
    expect(screen.getByText("2 из 3 дней")).toBeTruthy();
    expect(screen.getByText("Запустить проект")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Накопительная динамика задач дня" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Накопительное количество выполненных обычных задач" })).toBeTruthy();
  });

  it("обновляет период без перезагрузки и позволяет выбрать один день", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<StatisticsWorkspace/>);
    await screen.findByText("75%");
    await user.click(screen.getByRole("button", { name: "Сегодня" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/statistics/overview/?start=2026-11-24&end=2026-11-24"));

    await user.click(screen.getByRole("button", { name: "Свой период" }));
    fireEvent.change(screen.getByLabelText("Начальная дата"), { target: { value: "2026-10-10" } });
    fireEvent.change(screen.getByLabelText("Конечная дата"), { target: { value: "2026-10-10" } });
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/statistics/overview/?start=2026-10-10&end=2026-10-10"));
  });

  it("показывает задачи выбранного столбца", async () => {
    render(<StatisticsWorkspace/>);
    const bar = await screen.findByRole("button", { name: /24 ноября 2026 г.: выполнено 2/i });
    fireEvent.click(bar);
    expect(screen.getByText("Подготовить отчёт")).toBeTruthy();
    expect(screen.getByText("Ежедневная прогулка")).toBeTruthy();
    expect(screen.queryByText("Собрать материалы")).toBeNull();
  });

  it("показывает шкалу и не рисует столбец для нулевого значения", async () => {
    render(<StatisticsWorkspace/>);
    const zero = await screen.findByRole("button", { name: /23 ноября 2026 г.: выполнено 0/i });
    const completed = screen.getByRole("button", { name: /24 ноября 2026 г.: выполнено 2/i });
    expect(zero.querySelector("i")).toBeNull();
    expect(completed.querySelector("i")).toBeTruthy();
    expect(screen.getByLabelText("График выполненных обычных задач")).toBeTruthy();
  });

  it("отображает нейтральное пустое состояние и текст «Нет задач»", async () => {
    apiMock.mockResolvedValue({
      ...data,
      summary: { completed_tasks: 0, plan_progress: null, planned_total: 0, planned_completed: 0, active_days: 0, completed_goals: 0 },
      activity: { granularity: "day", buckets: [] }, calendar: [],
      goals: { active: [], completed: [], completed_subtasks: [] }, habits: []
    });
    render(<StatisticsWorkspace/>);
    expect((await screen.findAllByText("Нет задач")).length).toBeGreaterThan(0);
    expect(screen.getByText("За период данных нет")).toBeTruthy();
  });

  it("показывает ошибку API и повторяет запрос", async () => {
    apiMock.mockRejectedValueOnce(new Error("Сервис временно недоступен")).mockResolvedValueOnce(data);
    render(<StatisticsWorkspace/>);
    expect((await screen.findByRole("alert")).textContent).toContain("Сервис временно недоступен");
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(await screen.findByText("75%")).toBeTruthy();
    expect(apiMock).toHaveBeenCalledTimes(2);
  });
});
