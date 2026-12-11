import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShoppingWorkspace } from "./ShoppingWorkspace";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  errorMessage: (error: unknown) => error instanceof Error ? error.message : "Ошибка"
}));

const milk = { id: 1, name: "Молоко", quantity: "1.000", unit: "шт.", comment: "", purchased: false, purchased_at: null, created_at: "", updated_at: "" };
const bread = { id: 2, name: "Хлеб", quantity: "1.000", unit: "шт.", comment: "цельнозерновой", purchased: true, purchased_at: "2026-12-10T10:00:00Z", created_at: "", updated_at: "" };

describe("ShoppingWorkspace", () => {
  let nextId = 3;
  beforeEach(() => {
    nextId = 3;
    apiMock.mockReset();
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path === "/api/shopping/items/") return Promise.resolve([milk, bread]);
      if (path === "/api/shopping/items/" && options?.method === "POST") {
        const payload = JSON.parse(String(options.body));
        return Promise.resolve({ ...milk, id: nextId++, name: payload.name, quantity: payload.quantity, unit: payload.unit, comment: payload.comment });
      }
      if (path === "/api/shopping/items/1/" && options?.method === "PATCH") {
        const payload = JSON.parse(String(options.body));
        return Promise.resolve({ ...milk, ...payload, purchased_at: payload.purchased ? "2026-12-11T10:00:00Z" : null });
      }
      if (path === "/api/shopping/items/2/delete/" && options?.method === "DELETE") return Promise.resolve(null);
      if (path === "/api/shopping/items/clear-purchased/" && options?.method === "POST") return Promise.resolve({ deleted: 1 });
      return Promise.resolve(null);
    });
    vi.stubGlobal("confirm", vi.fn(() => true));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("показывает две группы и комментарий товара", async () => {
    render(<ShoppingWorkspace/>);
    expect(await screen.findByText("Молоко")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Нужно купить · 1" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Куплено · 1" })).toBeTruthy();
    expect(screen.getByText("цельнозерновой")).toBeTruthy();
    expect(screen.getAllByText("1 шт.")).toHaveLength(2);
  });

  it("показывает пустое состояние", async () => {
    apiMock.mockImplementation(() => Promise.resolve([]));
    render(<ShoppingWorkspace/>);
    expect(await screen.findByText("Список покупок пуст")).toBeTruthy();
  });

  it("быстро добавляет товары подряд и очищает форму", async () => {
    const user = userEvent.setup();
    render(<ShoppingWorkspace/>);
    await screen.findByText("Молоко");

    const nameInput = screen.getByLabelText("Новый товар");
    await user.type(nameInput, "Сыр");
    fireEvent.submit(nameInput.closest("form")!);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/shopping/items/", expect.objectContaining({ method: "POST" })));
    expect(await screen.findByText("Сыр")).toBeTruthy();
    expect((nameInput as HTMLInputElement).value).toBe("");

    await user.type(nameInput, "Яйца");
    fireEvent.submit(nameInput.closest("form")!);
    expect(await screen.findByText("Яйца")).toBeTruthy();
  });

  it("показывает ошибку о дубликате и сохраняет введённое", async () => {
    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path === "/api/shopping/items/") return Promise.resolve([milk]);
      if (path === "/api/shopping/items/" && options?.method === "POST") return Promise.reject(new Error("«Молоко» уже в списке покупок."));
      return Promise.resolve(null);
    });
    const user = userEvent.setup();
    render(<ShoppingWorkspace/>);
    await screen.findByText("Молоко");
    const nameInput = screen.getByLabelText("Новый товар");
    await user.type(nameInput, "Молоко");
    fireEvent.submit(nameInput.closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toContain("«Молоко» уже в списке покупок.");
    expect((nameInput as HTMLInputElement).value).toBe("Молоко");
  });

  it("отмечает купленным и возвращает обратно", async () => {
    render(<ShoppingWorkspace/>);
    await screen.findByText("Молоко");
    fireEvent.click(screen.getByRole("button", { name: "Отметить «Молоко» купленным" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Куплено · 2" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Вернуть «Молоко» в список покупок" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Нужно купить · 1" })).toBeTruthy());
  });

  it("редактирует товар", async () => {
    const user = userEvent.setup();
    render(<ShoppingWorkspace/>);
    await screen.findByText("Молоко");
    fireEvent.click(screen.getByRole("button", { name: "Редактировать «Молоко»" }));
    const editInput = screen.getByLabelText("Название товара");
    await user.clear(editInput);
    await user.type(editInput, "Кефир");
    fireEvent.submit(editInput.closest("form")!);
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/shopping/items/1/", expect.objectContaining({ method: "PATCH", body: expect.stringContaining("Кефир") })));
  });

  it("удаляет товар и очищает купленные", async () => {
    render(<ShoppingWorkspace/>);
    await screen.findByText("Хлеб");
    fireEvent.click(screen.getByRole("button", { name: "Удалить «Хлеб»" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/shopping/items/2/delete/", expect.objectContaining({ method: "DELETE" })));
    await waitFor(() => expect(screen.queryByText("Хлеб")).toBeNull());

    apiMock.mockImplementation((path: string, options?: RequestInit) => {
      if (!options && path === "/api/shopping/items/") return Promise.resolve([milk, bread]);
      if (path === "/api/shopping/items/clear-purchased/" && options?.method === "POST") return Promise.resolve({ deleted: 1 });
      return Promise.resolve(null);
    });
    cleanup();
    render(<ShoppingWorkspace/>);
    await screen.findByText("Хлеб");
    fireEvent.click(screen.getByRole("button", { name: "Удалить купленные" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/shopping/items/clear-purchased/", expect.objectContaining({ method: "POST" })));
    await waitFor(() => expect(screen.queryByText("Хлеб")).toBeNull());
    expect(screen.getByText("Молоко")).toBeTruthy();
  });
});
