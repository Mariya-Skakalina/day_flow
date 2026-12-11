import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GoalsWorkspace } from "./GoalsWorkspace";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  errorMessage: (error: unknown) => error instanceof Error ? error.message : "Ошибка"
}));

const firstSubtask = { id: 11, title: "Составить план", is_completed: false, completed_at: null, created_at: "", updated_at: "" };
const secondSubtask = { id: 12, title: "Сделать первый шаг", is_completed: false, completed_at: null, created_at: "", updated_at: "" };
const activeGoal = { id: 1, title: "Запустить проект", is_archived: false, completed_at: null, completed_count: 0, total_count: 2, progress: 0, subtasks: [firstSubtask, secondSubtask], created_at: "", updated_at: "" };
const halfDoneGoal = { ...activeGoal, completed_count: 1, progress: 50, subtasks: [{ ...firstSubtask, is_completed: true, completed_at: "2026-11-24T10:00:00Z" }, secondSubtask] };
const archivedGoal = { ...activeGoal, is_archived: true, completed_at: "2026-11-24T11:00:00Z", completed_count: 2, progress: 100, subtasks: activeGoal.subtasks.map((item) => ({ ...item, is_completed: true, completed_at: "2026-11-24T11:00:00Z" })) };

describe("GoalsWorkspace", () => {
  beforeEach(() => {
    apiMock.mockReset();
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path === "/api/goals/?status=active") return Promise.resolve([activeGoal]);
      if (!options && path === "/api/goals/?status=archived") return Promise.resolve([archivedGoal]);
      if (path === "/api/goals/" && options?.method === "POST") return Promise.resolve({ ...activeGoal, id: 3, title: "Новая цель", total_count: 0, subtasks: [] });
      if (path === "/api/goals/1/subtasks/" && options?.method === "POST") return Promise.resolve({ goal: { ...activeGoal, total_count: 3, subtasks: [...activeGoal.subtasks, { ...firstSubtask, id: 13, title: "Новый шаг" }] }, reactivated: false });
      if (path === "/api/goals/subtasks/11/complete/" && options?.method === "POST") return Promise.resolve({ goal: halfDoneGoal, celebration: "task" });
      return Promise.resolve(null);
    });
    vi.stubGlobal("confirm", vi.fn(() => true));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("показывает прогресс и создаёт цели и подзадачи", async () => {
    const user = userEvent.setup();
    render(<GoalsWorkspace/>);
    expect(await screen.findByText("Запустить проект")).toBeTruthy();
    expect(screen.getByText("0 из 2 выполнено")).toBeTruthy();

    await user.type(screen.getByLabelText("Новая подзадача"), "Новый шаг");
    fireEvent.submit(screen.getByLabelText("Новая подзадача").closest("form")!);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/goals/1/subtasks/", expect.objectContaining({ method: "POST" })));

    await user.type(screen.getByLabelText("Новая цель"), "Новая цель");
    fireEvent.submit(screen.getByLabelText("Новая цель").closest("form")!);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/goals/", expect.objectContaining({ method: "POST" })));
  });

  it("после выполнения шага показывает малое поздравление и убирает его из активных", async () => {
    render(<GoalsWorkspace/>);
    await screen.findByText("Составить план");
    fireEvent.click(screen.getByRole("button", { name: "Выполнить подзадачу «Составить план»" }));
    const celebration = await screen.findByRole("status");
    expect(celebration.classList.contains("goal-celebration")).toBe(false);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Выполнить подзадачу «Составить план»" })).toBeNull());
    expect(screen.getByText("50%")).toBeTruthy();
  });

  it("переключается на архив и показывает завершённые цели", async () => {
    render(<GoalsWorkspace/>);
    await screen.findByText("Запустить проект");
    fireEvent.click(screen.getByRole("tab", { name: "Архив" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/goals/?status=archived"));
    expect(await screen.findByText("100%")).toBeTruthy();
    expect(screen.getByText("Завершена")).toBeTruthy();
  });

  it("показывает вложенные группы сворачиваемыми и считает прогресс групп", async () => {
    const nestedGoal = { ...activeGoal, id: 30, title: "Освоить SQL", completed_count: 1, total_count: 2, progress: 50, subtasks: [
      { id: 21, title: "Модуль 1", parent_id: null, is_group: true, position: 1, is_completed: false, completed_at: null, created_at: "", updated_at: "", completed_count: 1, total_count: 2, progress: 50 },
      { id: 22, title: "Урок 9", parent_id: 21, is_group: true, position: 1, is_completed: false, completed_at: null, created_at: "", updated_at: "", completed_count: 1, total_count: 2, progress: 50 },
      { id: 23, title: "Задание 1", parent_id: 22, is_group: false, position: 1, is_completed: true, completed_at: "2026-12-10T10:00:00Z", created_at: "", updated_at: "" },
      { id: 24, title: "Задание 2", parent_id: 22, is_group: false, position: 2, is_completed: false, completed_at: null, created_at: "", updated_at: "" },
    ] };
    apiMock.mockImplementation((path: string) => path.includes("status=active") ? Promise.resolve([nestedGoal]) : Promise.resolve([]));
    render(<GoalsWorkspace/>);
    await screen.findByText("Освоить SQL");
    expect(screen.queryByText("Задание 2")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Раскрыть «Модуль 1»" }));
    expect(screen.getByText("Урок 9")).toBeTruthy();
    expect(screen.queryByText("Задание 2")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Раскрыть «Урок 9»" }));
    expect(screen.getByText("Задание 2")).toBeTruthy();
    expect(screen.getAllByText("1 из 2")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Свернуть «Модуль 1»" }));
    expect(screen.queryByText("Задание 2")).toBeNull();
  });

  it("массовое добавление из модалки шлёт ровно один запрос", async () => {
    const user = userEvent.setup();
    const nestedGoal = { ...activeGoal, id: 30, title: "Освоить SQL", completed_count: 0, total_count: 0, progress: 0, subtasks: [
      { id: 21, title: "Модуль 1", parent_id: null, is_group: true, position: 1, is_completed: false, completed_at: null, created_at: "", updated_at: "", completed_count: 0, total_count: 0, progress: 0 },
      { id: 22, title: "Урок 9", parent_id: 21, is_group: true, position: 1, is_completed: false, completed_at: null, created_at: "", updated_at: "", completed_count: 0, total_count: 0, progress: 0 },
    ] };
    let bulkCalls = 0;
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path.includes("status=active")) return Promise.resolve([nestedGoal]);
      if (path === "/api/goals/30/bulk-subtasks/" && options?.method === "POST") { bulkCalls += 1; return Promise.resolve({ goal: nestedGoal, reactivated: false, created_count: 2 }); }
      return Promise.resolve([]);
    });
    render(<GoalsWorkspace/>);
    await screen.findByText("Освоить SQL");
    fireEvent.click(screen.getByRole("button", { name: "Раскрыть «Модуль 1»" }));
    fireEvent.click(screen.getByRole("button", { name: "Раскрыть «Урок 9»" }));
    fireEvent.click(screen.getByRole("button", { name: "Массовое добавление в «Урок 9»" }));
    await user.type(screen.getByLabelText("Список элементов"), "Задание 3\nЗадание 4");
    expect(screen.getByText("Элементов: 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Добавить (2)" }));
    await waitFor(() => expect(bulkCalls).toBe(1));
    const call = apiMock.mock.calls.find(([path]) => path === "/api/goals/30/bulk-subtasks/")!;
    const body = JSON.parse(String((call[1] as RequestInit).body));
    expect(body.parent_id).toBe(22);
    expect(body.items).toEqual([{ title: "Задание 3" }, { title: "Задание 4" }]);
  });

  it("при завершении последнего шага показывает большой салют вместо малого", async () => {
    const oneStepGoal = { ...activeGoal, total_count: 1, subtasks: [firstSubtask] };
    const completedGoal = { ...oneStepGoal, is_archived: true, completed_at: "2026-11-24T11:00:00Z", completed_count: 1, progress: 100, subtasks: [{ ...firstSubtask, is_completed: true, completed_at: "2026-11-24T11:00:00Z" }] };
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path === "/api/goals/?status=active") return Promise.resolve([oneStepGoal]);
      if (path === "/api/goals/subtasks/11/complete/" && options?.method === "POST") return Promise.resolve({ goal: completedGoal, celebration: "goal" });
      return Promise.resolve([]);
    });
    render(<GoalsWorkspace/>);
    await screen.findByText("Составить план");
    fireEvent.click(screen.getByRole("button", { name: "Выполнить подзадачу «Составить план»" }));
    const celebration = await screen.findByRole("status");
    expect(celebration.classList.contains("goal-celebration")).toBe(true);
    expect(screen.getByText("Поздравляю тебя, мой босс! 💜")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });
});
