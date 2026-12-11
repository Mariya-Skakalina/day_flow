import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DashboardShell } from "./DashboardShell";

const { apiMock, replaceMock, pathnameState, routerMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  replaceMock: vi.fn(),
  pathnameState: { value: "/notes" },
  routerMock: { replace: vi.fn() }
}));

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameState.value,
  useRouter: () => routerMock
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));

const approvedUser = { username: "maria", first_name: "Мария", email: "maria@example.com", status: "approved" };

describe("DashboardShell", () => {
  beforeEach(() => {
    apiMock.mockReset();
    replaceMock.mockReset();
    routerMock.replace = replaceMock;
    pathnameState.value = "/notes";
  });

  afterEach(cleanup);

  it("показывает восемь маршрутов без библиотеки, пользователя и активный раздел", async () => {
    apiMock.mockResolvedValueOnce(approvedUser);
    render(<DashboardShell><h1>Содержимое</h1></DashboardShell>);

    expect(screen.getByText("Открываем DayFlow…")).toBeTruthy();
    await screen.findByRole("heading", { name: "Содержимое" });

    const expected = [
      ["Мой день", "/my-day"], ["Цели", "/goals"], ["Календарь", "/calendar"],
      ["Заметки", "/notes"], ["Покупки", "/shopping"], ["Карточки", "/flashcards"], ["Отдых", "/leisure"], ["Статистика", "/statistics"]
    ];
    for (const [label, href] of expected) expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(href);
    expect(screen.queryByRole("link", { name: "Привычки" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Библиотека" })).toBeNull();
    expect(screen.getByRole("link", { name: "Заметки" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("Мария")).toBeTruthy();
    expect(screen.getByText("maria@example.com")).toBeTruthy();
  });

  it("не показывает защищённое содержимое гостю", async () => {
    apiMock.mockRejectedValueOnce(new Error("Unauthorized"));
    render(<DashboardShell><h1>Секретный раздел</h1></DashboardShell>);
    expect(screen.queryByText("Секретный раздел")).toBeNull();
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/login"));
  });

  it("направляет неодобренного пользователя на ожидание", async () => {
    apiMock.mockResolvedValueOnce({ ...approvedUser, status: "pending" });
    render(<DashboardShell><h1>Секретный раздел</h1></DashboardShell>);
    await waitFor(() => expect(replaceMock).toHaveBeenCalledWith("/waiting"));
    expect(screen.queryByText("Секретный раздел")).toBeNull();
  });

  it("выходит через существующий защищённый API", async () => {
    apiMock.mockResolvedValueOnce(approvedUser).mockResolvedValueOnce(null);
    render(<DashboardShell><h1>Содержимое</h1></DashboardShell>);
    await screen.findByRole("heading", { name: "Содержимое" });
    fireEvent.click(screen.getByRole("button", { name: "Выйти из аккаунта" }));
    await waitFor(() => expect(apiMock).toHaveBeenLastCalledWith("/api/auth/logout/", { method: "POST", body: "{}" }));
    expect(replaceMock).toHaveBeenCalledWith("/login");
  });

  it("открывает настройки из блока профиля",async()=>{
    apiMock.mockResolvedValueOnce(approvedUser).mockResolvedValueOnce({completion_marker_style:"square",resolved_marker_style:"square",resolved_marker_color:"#789652",local_date:"2026-11-25"});
    render(<DashboardShell><h1>Содержимое</h1></DashboardShell>);
    await screen.findByRole("heading",{name:"Содержимое"});
    fireEvent.click(screen.getByRole("button",{name:"Открыть настройки"}));
    expect(screen.getByRole("dialog",{name:"Внешний вид"})).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(12);
  });
});
