import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TrainingSessionView } from "./TrainingSessionView";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: apiMock, errorMessage: () => "Ошибка" }));

const folder = { id: 1, name: "English", total_count: 1, learning_count: 0, review_count: 1, archived_count: 0, created_at: "", updated_at: "" };
const card = { id: 2, folder: 1, term: "umbrella", translation: "зонт", alternative_translations: [], alternative_terms: [], image_url: null, pronunciation: "", example: "", comment: "", status: "review" as const, status_label: "Повторяю", created_at: "", updated_at: "" };
const session = { id: 7, folder: 1, source_status: "review" as const, mode: "to_target" as const, current_index: 0, total: 1, correct_count: 0, incorrect_count: 0, skipped_count: 0, answers: [], created_at: "", completed_at: null };
const task = { session_id: 7, index: 1, total: 1, card_id: 2, task_type: "to_target" as const, instruction: "Переведите на изучаемый язык", prompt: "зонт", image_url: null };

describe("TrainingSessionView", () => {
  beforeEach(() => apiMock.mockReset().mockImplementation((path: string, options?: RequestInit) => {
    if (path === "/api/flashcards/training/start/") return Promise.resolve({ session, task });
    if (String(path).endsWith("/answer/")) return Promise.resolve({ result: { is_correct: false, is_skipped: false, user_answer: "umbella", correct_answer: "umbrella" }, next_task: null, completed: true });
    if (path === "/api/flashcards/training/7/") return Promise.resolve({ ...session, current_index: 1, completed_at: "now", incorrect_count: 1, answers: [{ id: 1, card: 2, card_term: "umbrella", card_translation: "зонт", task_type: "to_target", user_answer: "umbella", correct_answer: "umbrella", is_correct: false, is_skipped: false, answered_at: "" }] });
    if (options?.method === "PATCH") return Promise.resolve(card);
    return Promise.resolve({});
  }));
  afterEach(cleanup);

  it("не показывает ответ до проверки и выводит итог ошибки", async () => {
    render(<TrainingSessionView folder={folder} sourceStatus="review" cards={[card]} onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(screen.queryByText("umbrella")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Начать тренировку" }));
    await screen.findByText("зонт");
    expect(screen.queryByText("umbrella")).toBeNull();
    fireEvent.change(screen.getByLabelText("Ваш ответ"), { target: { value: "umbella" } });
    fireEvent.click(screen.getByRole("button", { name: "Проверить" }));
    expect(await screen.findByRole("heading", { name: "Тренировка завершена" })).toBeTruthy();
    expect(screen.getByText("umbrella")).toBeTruthy();
    expect(apiMock.mock.calls.some(([path]) => path === "/api/flashcards/cards/2/")).toBe(false);
  });

  it("сохраняет ручное перемещение статуса без сброса тренировки", async () => {
    render(<TrainingSessionView folder={folder} sourceStatus="review" cards={[card]} onClose={vi.fn()} onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Начать тренировку" }));
    await screen.findByText("зонт");
    fireEvent.click(screen.getByRole("button", { name: "Архив" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/flashcards/cards/2/", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "archived" }) })));
    expect(screen.getByText("зонт")).toBeTruthy();
  });
});
