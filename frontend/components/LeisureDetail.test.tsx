import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LeisureDetail } from "./LeisureDetail";

const { apiMock, pushMock } = vi.hoisted(() => ({ apiMock: vi.fn(), pushMock: vi.fn() }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "1" }), useRouter: () => ({ push: pushMock }) }));
vi.mock("@/lib/api", () => ({ api: apiMock, errorMessage: () => "Ошибка запроса" }));

const base = {
  id: 1, title: "Главная история", alternative_names: ["Другое имя"], cover_url: null, format: "series", format_label: "Сериал",
  country: "", release_year: null, description: "Сюжет", status: "watching", status_label: "Смотрю", total_episodes: 12,
  current_episode: 3, rating: 8, watch_links: ["https://example.com/watch"], tags: ["Поезда", "Месть"], comment: "Хорошо",
  is_favorite: false, created_at: "", updated_at: ""
};
const recommendation = { ...base, id: 2, title: "Похожая история", status: "planned", status_label: "В планах", matching_count: 2, common_tags: ["Поезда", "Месть"] };

describe("LeisureDetail", () => {
  beforeEach(() => {
    apiMock.mockReset().mockImplementation((path: string, options?: RequestInit) => {
      if (path === "/api/leisure/items/1/") return Promise.resolve(options ? { ...base, ...JSON.parse(String(options.body)) } : base);
      if (path === "/api/leisure/tags/") return Promise.resolve([]);
      if (path.includes("recommendations")) return Promise.resolve([recommendation]);
      return Promise.resolve(recommendation);
    });
  });
  afterEach(cleanup);

  it("показывает подробности и рекомендации по общим тегам", async () => {
    render(<LeisureDetail />);
    expect(await screen.findByRole("heading", { name: "Главная история" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Похожие истории" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Похожая история" })).toBeTruthy();
    expect(screen.getByText("2 общих")).toBeTruthy();
  });

  it("быстро меняет избранное и обновляет рекомендации", async () => {
    render(<LeisureDetail />);
    await screen.findByRole("heading", { name: "Главная история" });
    fireEvent.click(screen.getByRole("button", { name: /В избранное/ }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/api/leisure/items/1/", expect.objectContaining({ method: "PATCH" })));
    expect(apiMock.mock.calls.filter(([path]) => String(path).includes("recommendations")).length).toBeGreaterThan(1);
  });
});
