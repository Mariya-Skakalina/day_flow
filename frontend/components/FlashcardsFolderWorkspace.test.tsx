import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FlashcardsFolderWorkspace } from "./FlashcardsFolderWorkspace";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "1" }) }));
vi.mock("@/lib/api", () => ({ api: apiMock, errorMessage: () => "Ошибка" }));

const folder = { id: 1, name: "English", total_count: 1, learning_count: 1, review_count: 0, archived_count: 0, created_at: "", updated_at: "" };
const card = { id: 2, folder: 1, term: "umbrella", translation: "зонт", alternative_translations: ["зонтик"], alternative_terms: [], image_url: null, pronunciation: "ʌmˈbrelə", example: "Take an umbrella.", comment: "", status: "learning", status_label: "Изучаю", created_at: "", updated_at: "" };

describe("FlashcardsFolderWorkspace", () => {
  beforeEach(() => apiMock.mockReset().mockImplementation((path: string, options?: RequestInit) => {
    if (path === "/api/flashcards/folders/1/") return Promise.resolve(folder);
    if (options?.method === "PATCH") return Promise.resolve({ ...card, status: JSON.parse(String(options.body)).status ?? card.status });
    return Promise.resolve([card]);
  }));
  afterEach(cleanup);

  it("показывает вкладки и Unicode-карточку", async () => {
    render(<FlashcardsFolderWorkspace />);
    expect(await screen.findByRole("heading", { name: "English" })).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "umbrella" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Изучаю/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("переводит известную карточку в повторение из режима изучения", async () => {
    render(<FlashcardsFolderWorkspace />); await screen.findByRole("heading", { name: "umbrella" });
    fireEvent.click(screen.getByRole("button", { name: "Начать изучение" }));
    fireEvent.click(screen.getByRole("button", { name: /Знаю/ }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/flashcards/cards/2/", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "review" }) })));
  });

  it("крестик оставляет карточку в изучении без PATCH", async () => {
    render(<FlashcardsFolderWorkspace />); await screen.findByRole("heading", { name: "umbrella" });
    fireEvent.click(screen.getByRole("button", { name: "Начать изучение" }));
    fireEvent.click(screen.getByRole("button", { name: /Ещё изучаю/ }));
    expect(apiMock.mock.calls.some(([, options]) => options?.method === "PATCH")).toBe(false);
    expect(screen.getByRole("heading", { name: "Хорошая работа!" })).toBeTruthy();
  });
});
