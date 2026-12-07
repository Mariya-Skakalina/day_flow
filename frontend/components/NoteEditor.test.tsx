import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NoteEditor } from "./NoteEditor";

vi.mock("@/lib/api", () => ({ api: vi.fn(), errorMessage: () => "Ошибка" }));

describe("NoteEditor", () => {
  afterEach(cleanup);

  it("показывает полный набор инструментов Tiptap", async () => {
    render(<NoteEditor noteId={1} content="<p>Текст</p>" onChange={vi.fn()} onError={vi.fn()}/>);
    for (const name of [
      "Жирный", "Курсив", "Подчёркивание", "Зачёркивание", "Заголовок",
      "Маркированный список", "Нумерованный список", "Чек-лист", "Цитата",
      "Ссылка", "Блок кода", "Таблица", "Изображение",
    ]) expect(await screen.findByRole("button", { name })).toBeTruthy();
    expect(screen.getByLabelText("Содержимое заметки").textContent).toContain("Текст");
  });
});
