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
