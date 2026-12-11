import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MyDayWorkspace } from "./MyDayWorkspace";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  errorMessage: (error: unknown) => error instanceof Error ? error.message : "Ошибка"
}));

const task = { id: 1, title: "Задача дня", date: "2026-11-23", is_completed: false, goal_subtask_id: null, goal_id: null, goal_title: null, goal_subtask_title: null, created_at: "", updated_at: "" };
const habit = { id: 2, title: "Пить воду", completed: false, created_at: "", updated_at: "" };
const availableSubtask = { id: 8, title: "Подготовить портфолио", goal_id: 5, goal_title: "Найти новую работу" };

describe("MyDayWorkspace", () => {
  beforeEach(() => {
    apiMock.mockReset();
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path.startsWith("/api/planner/tasks/")) return Promise.resolve([task]);
      if (!options && path.startsWith("/api/habits/")) return Promise.resolve([habit]);
      if (!options && path.startsWith("/api/goals/subtasks/available/")) return Promise.resolve([availableSubtask]);
      if (!options && path.startsWith("/api/planner/calendar/")) return Promise.resolve([]);
      if (path === "/api/planner/tasks/" && options?.method === "POST") return Promise.resolve({ ...task, id: 3, title: "Новая задача" });
      if (path === "/api/planner/goal-tasks/" && options?.method === "POST") return Promise.resolve({ ...task, id: 9, title: availableSubtask.title, goal_subtask_id: availableSubtask.id, goal_id: availableSubtask.goal_id, goal_title: availableSubtask.goal_title, goal_subtask_title: availableSubtask.title });
      if (path.startsWith("/api/habits/?date=") && options?.method === "POST") return Promise.resolve({ ...habit, id: 4, title: "Чтение" });
      if (path.startsWith("/api/planner/tasks/1/") && options?.method === "PATCH") return Promise.resolve({ ...task, ...JSON.parse(String(options.body)), celebration: "task" });
      return Promise.resolve(null);
    });
    vi.stubGlobal("confirm", vi.fn(() => true));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("загружает задачи и привычки только выбранной даты", async () => {
    render(<MyDayWorkspace/>);
    expect(await screen.findByText("Задача дня")).toBeTruthy();
    expect(screen.getByText("Пить воду")).toBeTruthy();
    const calls = apiMock.mock.calls.map(([path]) => String(path));
    expect(calls.some((path) => /^\/api\/planner\/tasks\/\?date=\d{4}-\d{2}-\d{2}$/.test(path))).toBe(true);
    expect(calls.some((path) => /^\/api\/habits\/\?date=\d{4}-\d{2}-\d{2}$/.test(path))).toBe(true);
  });

  it("переключает месяц и выбранную дату", async () => {
    render(<MyDayWorkspace/>);
    await screen.findByText("Задача дня");
    const before = screen.getByLabelText("Выбор даты").textContent;
    fireEvent.click(screen.getByRole("button", { name: "Следующий месяц" }));
    expect(screen.getByLabelText("Выбор даты").textContent).not.toBe(before);
    const dateButtons = screen.getByLabelText("Выбор даты").querySelectorAll<HTMLButtonElement>('.mini-days button');
    fireEvent.click(dateButtons[0]);
    await waitFor(() => expect(apiMock.mock.calls.filter(([path]) => String(path).startsWith("/api/planner/tasks/")).length).toBe(2));
  });

  it("создаёт задачу и привычку через API", async () => {
    const user = userEvent.setup();
    render(<MyDayWorkspace/>);
    await screen.findByText("Задача дня");

    await user.type(screen.getByLabelText("Новая задача"), "Новая задача");
    fireEvent.submit(screen.getByLabelText("Новая задача").closest("form")!);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/planner/tasks/", expect.objectContaining({ method: "POST" })));

    await user.type(screen.getByLabelText("Новая привычка"), "Чтение");
    fireEvent.submit(screen.getByLabelText("Новая привычка").closest("form")!);
    await waitFor(() => expect(apiMock.mock.calls.some(([path, options]) => String(path).startsWith("/api/habits/?date=") && options?.method === "POST")).toBe(true));
  });

  it("добавляет доступную подзадачу цели в выбранный день", async () => {
    render(<MyDayWorkspace/>);
    const option = await screen.findByText("Подготовить портфолио");
    fireEvent.click(option.closest(".goal-day-option")!.querySelector("button")!);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/planner/goal-tasks/", expect.objectContaining({
      method: "POST",
      body: expect.stringContaining(`\"subtask_id\":${availableSubtask.id}`)
    })));
    expect(screen.queryByText("Подготовить портфолио")).toBeTruthy();
  });

  it("добавляет несколько заданий из разных целей одним запросом", async () => {
    const first = { ...availableSubtask, path: ["Модуль 1"] };
    const second = { id: 10, title: "Grammar", goal_id: 6, goal_title: "Английский", path: ["Unit 9", "Student's Book"] };
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path.startsWith("/api/planner/tasks/")) return Promise.resolve([task]);
      if (!options && path.startsWith("/api/habits/")) return Promise.resolve([habit]);
      if (!options && path.startsWith("/api/goals/subtasks/available/")) return Promise.resolve([first, second]);
      if (!options && path.startsWith("/api/planner/calendar/")) return Promise.resolve([]);
      if (path === "/api/planner/goal-tasks/bulk/" && options?.method === "POST") {
        const payload = JSON.parse(String(options.body));
        return Promise.resolve({
          tasks: payload.subtask_ids.map((id: number, index: number) => ({ ...task, id: 100 + index, title: id === 8 ? first.title : second.title, goal_subtask_id: id })),
          added_count: payload.subtask_ids.length,
          skipped_ids: [],
        });
      }
      return Promise.resolve(null);
    });
    render(<MyDayWorkspace/>);
    await screen.findByText("Задача дня");
    expect(screen.getByText("Английский › Unit 9 › Student's Book")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Выбрать «Подготовить портфолио»"));
    fireEvent.click(screen.getByLabelText("Выбрать «Grammar»"));
    fireEvent.click(screen.getByRole("button", { name: "Добавить выбранные (2)" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/planner/goal-tasks/bulk/", expect.objectContaining({
      method: "POST",
      body: expect.stringContaining("\"subtask_ids\":[8,10]"),
    })));
    await waitFor(() => expect(screen.queryByLabelText("Выбрать «Grammar»")).toBeNull());
    expect(screen.getAllByText("Grammar").length).toBeGreaterThan(0);
  });

  it("редактирует и удаляет записи с подтверждением", async () => {
    const user = userEvent.setup();
    render(<MyDayWorkspace/>);
    await screen.findByText("Задача дня");

    await user.click(screen.getByRole("button", { name: "Редактировать привычку «Пить воду»" }));
    const edit = screen.getByLabelText("Название привычки");
    await user.clear(edit);
    await user.type(edit, "Стакан воды");
    fireEvent.submit(edit.closest("form")!);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/habits/2/", expect.objectContaining({ method: "PATCH" })));

    await user.click(screen.getByRole("button", { name: "Удалить задачу «Задача дня»" }));
    expect(window.confirm).toHaveBeenCalled();
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/planner/tasks/1/", { method: "DELETE" }));
  });

  it("показывает поздравление только после сохранения и плавно убирает выполненную задачу", async () => {
    const completedTask = { ...task, is_completed: true, celebration: "task" as const };
    let resolveToggle: ((value: typeof completedTask) => void) | undefined;
    const toggleResult = new Promise<typeof completedTask>((resolve) => { resolveToggle = resolve; });
    render(<MyDayWorkspace/>);
    await screen.findByText("Задача дня");
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (path === "/api/planner/tasks/1/" && options?.method === "PATCH") return toggleResult;
      if (!options && path.startsWith("/api/planner/calendar/")) return Promise.resolve([]);
      return Promise.resolve(null);
    });
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole("button", { name: "Отметить задачу «Задача дня»" }));
    expect(screen.queryByRole("status")).toBeNull();

    await act(async () => {
      resolveToggle?.(completedTask);
      await Promise.resolve();
    });

    expect(apiMock).toHaveBeenCalledWith("/api/planner/tasks/1/", expect.objectContaining({
      method: "PATCH",
      body: JSON.stringify({ is_completed: true })
    }));
    const celebration = screen.getByRole("status");
    expect([
      "Ох, какая молодец! 💜",
      "Ты супер! ✨",
      "Ещё одна победа!",
      "Умница! Так держать!",
      "Минус одна задача. Красота!",
      "Молодец, малышка!",
      "Красотка!",
      "Удачного дня!"
    ].some((message) => celebration.textContent?.includes(message))).toBe(true);
    expect(screen.getByText("Задача дня").closest(".day-item")?.classList.contains("is-leaving")).toBe(true);

    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByText("Задача дня")).toBeNull();
    act(() => vi.advanceTimersByTime(1400));
    expect(screen.queryByRole("status")).toBeNull();
  });
});
