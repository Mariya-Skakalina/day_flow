import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LeisureCatalog } from "./LeisureCatalog";

const { apiMock } = vi.hoisted(() => ({ apiMock: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: apiMock, errorMessage: () => "Ошибка запроса" }));

const item = {
  id: 1, title: "История", alternative_names: [], cover_url: null, format: "drama", format_label: "Дорама",
  country: "Корея", release_year: 2026, description: "", status: "planned", status_label: "В планах",
  total_episodes: null, current_episode: null, rating: 9, watch_links: [], tags: ["Месть"], comment: "",
  is_favorite: false, created_at: "2026-11-25T10:00:00Z", updated_at: "2026-11-25T10:00:00Z"
};

describe("LeisureCatalog", () => {
  beforeEach(() => {
    apiMock.mockReset().mockImplementation((path: string, options?: RequestInit) => {
      if (path === "/api/leisure/tags/") return Promise.resolve([{ id: 1, name: "Месть", created_at: "" }]);
      if (options?.method === "PATCH") return Promise.resolve({ ...item, is_favorite: true });
      if (options?.method === "POST") return Promise.resolve({ ...item, title: JSON.parse(String(options.body)).title });
      return Promise.resolve([item]);
    });
  });
  afterEach(cleanup);

  it("показывает каталог и переключает избранное без открытия карточки", async () => {
    render(<LeisureCatalog />);
    expect(await screen.findByRole("heading", { name: "История" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Добавить в избранное" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/leisure/items/1/", expect.objectContaining({ method: "PATCH" })));
  });

  it("позволяет быстро создать произведение только с названием", async () => {
    render(<LeisureCatalog />);
    await screen.findByRole("heading", { name: "История" });
    fireEvent.click(screen.getByRole("button", { name: "＋ Добавить" }));
    fireEvent.change(screen.getByLabelText("Название"), { target: { value: "Новая история" } });
    fireEvent.click(screen.getByRole("button", { name: "Сохранить" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/leisure/items/", expect.objectContaining({ method: "POST" })));
    const call = apiMock.mock.calls.find(([path, options]) => path === "/api/leisure/items/" && options?.method === "POST");
    expect(JSON.parse(call?.[1].body).title).toBe("Новая история");
  });

  it("отправляет совместные фильтры и режим AND", async () => {
    render(<LeisureCatalog />);
    await screen.findByRole("heading", { name: "История" });
    fireEvent.change(screen.getByLabelText("Поиск"), { target: { value: "тайное" } });
    fireEvent.change(screen.getByLabelText("Формат"), { target: { value: "drama" } });
    fireEvent.change(screen.getByLabelText("Страна"), { target: { value: "Корея" } });
    fireEvent.change(screen.getByLabelText("Тег для фильтра"), { target: { value: "Месть" } });
    fireEvent.click(screen.getByRole("button", { name: "＋" }));
    await waitFor(() => expect(apiMock.mock.calls.some(([path]) => typeof path === "string" && path.includes("q=%D1%82%D0%B0%D0%B9%D0%BD%D0%BE%D0%B5") && path.includes("format=drama") && path.includes("country=%D0%9A%D0%BE%D1%80%D0%B5%D1%8F") && path.includes("tag=%D0%9C%D0%B5%D1%81%D1%82%D1%8C") && path.includes("tag_mode=and"))).toBe(true));
  });
});
