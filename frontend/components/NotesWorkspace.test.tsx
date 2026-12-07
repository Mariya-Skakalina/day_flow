import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotesWorkspace } from "./NotesWorkspace";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));

vi.mock("@/lib/api", () => ({ api: apiMock, errorMessage: () => "Ошибка сохранения" }));
vi.mock("@/components/NoteEditor", () => ({
  NoteEditor: ({ content, onChange }: { content: string; onChange: (value: string) => void }) => <textarea aria-label="Содержимое заметки" value={content} onChange={(event) => onChange(event.target.value)}/>,
}));

const note = {
  id: 1, title: "Идея", content: "<p>Текст</p>", excerpt: "Текст", color: "lilac", is_pinned: false,
  state: "active", tags: ["Работа"], folder: null, deleted_at: null, created_at: "2026-11-20T10:00:00Z", updated_at: "2026-11-24T10:00:00Z",
};

describe("NotesWorkspace", () => {
  beforeEach(() => {
    apiMock.mockReset();
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path === "/api/notes/tags/") return Promise.resolve(["Работа"]);
      if (!options && path === "/api/notes/folders/") return Promise.resolve([
        { id: 10, name: "Английский", parent: null, note_count: 1, child_count: 1, created_at: "", updated_at: "" },
        { id: 11, name: "Грамматика", parent: 10, note_count: 0, child_count: 0, created_at: "", updated_at: "" },
      ]);
      if (!options && path === "/api/auth/me/") return Promise.resolve({ id: 1, username: "owner" });
      if (!options && path.startsWith("/api/notes/?")) return Promise.resolve([note]);
      if (path === "/api/notes/" && options?.method === "POST") return Promise.resolve({ ...note, id: 2, title: "" });
      if (path === "/api/notes/1/" && options?.method === "PATCH") return Promise.resolve({ ...note, ...JSON.parse(String(options.body)) });
      if (path.startsWith("/api/notes/1/delete/") && options?.method === "DELETE") return Promise.resolve({ ...note, state: "trashed" });
      return Promise.resolve(null);
    });
    vi.stubGlobal("confirm", vi.fn(() => true));
  });

  afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("создаёт и открывает заметку в редакторе", async () => {
    render(<NotesWorkspace/>);
    await screen.findByText("Идея");
    fireEvent.click(screen.getByRole("button", { name: "+ Новая заметка" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(apiMock).toHaveBeenCalledWith("/api/notes/", expect.objectContaining({ method: "POST" }));
  });

  it("автоматически сохраняет заголовок и форматированное содержимое после паузы", async () => {
    render(<NotesWorkspace/>);
    fireEvent.click(await screen.findByText("Идея"));
    vi.useFakeTimers();
    fireEvent.change(screen.getByLabelText("Заголовок заметки"), { target: { value: "Новая идея" } });
    fireEvent.change(screen.getByLabelText("Содержимое заметки"), { target: { value: "<p><strong>Готово</strong></p>" } });
    expect(screen.getAllByText("Сохранение…").length).toBeGreaterThan(0);
    await act(async () => { vi.advanceTimersByTime(1410); await Promise.resolve(); });
    expect(apiMock).toHaveBeenCalledWith("/api/notes/1/", expect.objectContaining({
      method: "PATCH", body: expect.stringContaining("<strong>Готово</strong>"),
    }));
  });

  it("ищет, фильтрует по тегу и меняет сортировку", async () => {
    const user = userEvent.setup();
    render(<NotesWorkspace/>);
    await screen.findByText("Идея");
    await user.type(screen.getByPlaceholderText("Поиск по заметкам"), "текст");
    await waitFor(() => expect(apiMock.mock.calls.some(([path]) => String(path).includes("q=%D1%82%D0%B5%D0%BA%D1%81%D1%82"))).toBe(true), { timeout: 1000 });
    await user.selectOptions(screen.getByLabelText("Фильтр по тегу"), "Работа");
    await user.selectOptions(screen.getByLabelText("Сортировка заметок"), "created_asc");
    await waitFor(() => expect(apiMock.mock.calls.some(([path]) => String(path).includes("tag=%D0%A0%D0%B0%D0%B1%D0%BE%D1%82%D0%B0") && String(path).includes("sort=created_asc"))).toBe(true));
  });

  it("закрепляет и архивирует заметку", async () => {
    render(<NotesWorkspace/>);
    await screen.findByText("Идея");
    fireEvent.click(screen.getByRole("button", { name: "Закрепить «Идея»" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/notes/1/", expect.objectContaining({ body: JSON.stringify({ is_pinned: true }) })));
    fireEvent.click(screen.getByText("Идея"));
    fireEvent.click(screen.getByRole("button", { name: "В архив" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/notes/1/", expect.objectContaining({ body: JSON.stringify({ state: "archived" }) })));
  });

  it("мягко удаляет заметку", async () => {
    render(<NotesWorkspace/>);
    fireEvent.click(await screen.findByText("Идея"));
    fireEvent.click(screen.getByRole("button", { name: "В корзину" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/notes/1/delete/", { method: "DELETE" }));
  });

  it("выбирает подпапку по полному пути из стилизованного списка", async () => {
    render(<NotesWorkspace/>);
    fireEvent.click(await screen.findByText("Идея"));
    fireEvent.click(screen.getByRole("button", { name: "Папка заметки" }));
    const option = await screen.findByRole("option", { name: /Английский \/ Грамматика/ });
    vi.useFakeTimers();
    fireEvent.click(option);
    await act(async () => { vi.advanceTimersByTime(1410); await Promise.resolve(); });
    expect(apiMock).toHaveBeenCalledWith("/api/notes/1/", expect.objectContaining({ body: expect.stringContaining('"folder":11') }));
  });

  it("использует одинаковую структуру строк для папки и подпапки", async () => {
    render(<NotesWorkspace/>);
    await screen.findByText("Идея");
    fireEvent.click(screen.getByRole("button", { name: "Раскрыть Английский" }));

    const rootButton = screen.getByRole("button", { name: /Английский\s*1/ });
    const childButton = screen.getByRole("button", { name: /Грамматика\s*0/ });
    const rootRow = rootButton.closest(".note-folder-row");
    const childRow = childButton.closest(".note-folder-row");

    expect(rootButton.classList.contains("note-folder-main")).toBe(true);
    expect(childButton.classList.contains("note-folder-main")).toBe(true);
    expect(rootRow?.children).toHaveLength(3);
    expect(childRow?.children).toHaveLength(3);
    expect(childRow?.classList.contains("is-child")).toBe(true);
    expect(childRow?.firstElementChild?.classList.contains("folder-toggle-spacer")).toBe(true);
    expect(rootButton.querySelector("svg.folder-row-icon")).toBeTruthy();
    expect(childButton.querySelector("svg.folder-row-icon")).toBeTruthy();
    expect(rootButton.textContent).not.toContain("📁");
    expect(childButton.textContent).not.toContain("📁");

    fireEvent.click(childButton);
    expect(childButton.classList.contains("is-active")).toBe(true);
    expect(childButton.querySelector("b")?.textContent).toBe("Грамматика");
    expect(childButton.querySelector("small")?.textContent).toBe("0");
  });
});
