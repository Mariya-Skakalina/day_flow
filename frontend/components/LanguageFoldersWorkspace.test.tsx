import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LanguageFoldersWorkspace } from "./LanguageFoldersWorkspace";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: apiMock, errorMessage: () => "Ошибка" }));

const folder = { id: 1, name: "中文", total_count: 3, learning_count: 1, review_count: 1, archived_count: 1, created_at: "", updated_at: "" };

describe("LanguageFoldersWorkspace", () => {
  beforeEach(() => apiMock.mockReset().mockImplementation((_path: string, options?: RequestInit) => options?.method ? Promise.resolve(folder) : Promise.resolve([folder])));
  afterEach(cleanup);

  it("показывает языковые папки и реальные счётчики", async () => {
    render(<LanguageFoldersWorkspace />);
    expect(await screen.findByRole("heading", { name: "中文" })).toBeTruthy();
    expect(screen.getByText("3 карточек")).toBeTruthy();
    expect(screen.getByRole("link", { name: /中文/ }).getAttribute("href")).toBe("/flashcards/1");
  });

  it("создаёт папку с произвольным названием", async () => {
    render(<LanguageFoldersWorkspace />); await screen.findByRole("heading", { name: "中文" });
    fireEvent.change(screen.getByLabelText("Название языковой папки"), { target: { value: "한국어" } });
    fireEvent.click(screen.getByRole("button", { name: /Создать папку/ }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/flashcards/folders/", expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "한국어" }) })));
  });
});
