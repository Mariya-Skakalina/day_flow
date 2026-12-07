import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CalendarWorkspace } from "./CalendarWorkspace";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  errorMessage: (error: unknown) => error instanceof Error ? error.message : "Ошибка",
}));

const recurringTask = {
  id: 7, title: "Английский", date: "2026-11-24", is_completed: false,
  goal_subtask_id: null, goal_title: null, recurrence_id: 3, repeat_type: "weekdays",
  repeat_interval: 1, repeat_weekdays: [1, 3, 5], repeat_start_date: "2026-11-24", repeat_end_date: null,
};

describe("CalendarWorkspace", () => {
  beforeEach(() => {
    apiMock.mockReset();
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path.startsWith("/api/planner/tasks/")) return Promise.resolve([recurringTask]);
      if (!options && path.startsWith("/api/planner/calendar/")) return Promise.resolve([{ date: "2026-11-24", total: 1, completed: 0, progress: 0 }]);
      if (path === "/api/planner/tasks/" && options?.method === "POST") return Promise.resolve({ ...recurringTask, id: 8, ...JSON.parse(String(options.body)) });
      if (path === "/api/planner/tasks/7/" && options?.method === "PATCH") return Promise.resolve({ ...recurringTask, ...JSON.parse(String(options.body)) });
      return Promise.resolve(null);
    });
    vi.stubGlobal("confirm", vi.fn(() => true));
  });

  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("создаёт повторяющуюся задачу с компактными настройками", async () => {
    const user = userEvent.setup();
    render(<CalendarWorkspace/>);
    await screen.findByText("Английский");
    await user.type(screen.getByLabelText("Название"), "Почистить зубы");
    await user.selectOptions(screen.getByLabelText("Повторение"), "daily");
    fireEvent.submit(screen.getByLabelText("Название").closest("form")!);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/planner/tasks/", expect.objectContaining({
      method: "POST",
      body: expect.stringContaining('"repeat_type":"daily"'),
    })));
  });

  it("предлагает область изменения для повторяющейся задачи", async () => {
    const user = userEvent.setup();
    render(<CalendarWorkspace/>);
    await screen.findByText("Английский");
    await user.click(screen.getByRole("button", { name: "Редактировать задачу «Английский»" }));
    const input = screen.getByLabelText("Название");
    await user.clear(input);
    await user.type(input, "Английский вечером");
    fireEvent.submit(input.closest("form")!);
    expect(await screen.findByRole("dialog", { name: "Что изменить?" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Эту и все будущие" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/planner/tasks/7/", expect.objectContaining({
      method: "PATCH",
      body: expect.stringContaining('"scope":"future"'),
    })));
  });

  it("после выполнения сохраняет задачу в истории дня и обновляет прогресс", async () => {
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path.startsWith("/api/planner/tasks/")) return Promise.resolve([recurringTask]);
      if (!options && path.startsWith("/api/planner/calendar/")) return Promise.resolve([]);
      if (path === "/api/planner/tasks/7/" && options?.method === "PATCH") return Promise.resolve({ ...recurringTask, is_completed: true, celebration: "task" });
      return Promise.resolve(null);
    });
    render(<CalendarWorkspace/>);
    await screen.findByText("Английский");
    fireEvent.click(screen.getByRole("button", { name: "Выполнить задачу «Английский»" }));
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getByText("Английский")).toBeTruthy();
    await waitFor(() => expect(apiMock.mock.calls.filter(([path]) => String(path).startsWith("/api/planner/calendar/")).length).toBeGreaterThan(1));
  });
});
