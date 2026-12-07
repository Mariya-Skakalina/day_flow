import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import LoginPage from "./page";

const { apiMock, replaceMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  replaceMock: vi.fn()
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: replaceMock })
}));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  ApiError: class ApiError extends Error {
    constructor(public status: number, public data: Record<string, unknown>) {
      super(typeof data.detail === "string" ? data.detail : "Ошибка входа.");
    }
  },
  errorMessage: (error: unknown) => error instanceof Error ? error.message : "Ошибка входа."
}));

vi.mock("@/lib/useCsrf", () => ({
  useCsrf: () => ({ csrfToken: "csrf-test-token", csrfError: "" })
}));

describe("LoginPage", () => {
  beforeEach(() => {
    apiMock.mockReset();
    replaceMock.mockReset();
  });

  afterEach(cleanup);

  it("отправляет JSON POST и открывает Мой день", async () => {
    apiMock.mockResolvedValue({ status: "approved" });
    const user = userEvent.setup();
    const { container } = render(<LoginPage />);
    const form = container.querySelector("form");

    expect(form?.method).toBe("post");
    expect(form?.getAttribute("action")).toBe("/api/auth/login/");
    expect(container.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]')?.value).toBe("csrf-test-token");

    await user.type(screen.getByLabelText("Email или имя пользователя"), "approved@example.com");
    await user.type(screen.getByLabelText("Пароль"), "SafePassphrase!548");
    fireEvent.submit(form!);

    await waitFor(() => expect(apiMock).toHaveBeenCalledOnce());
    const [path, request] = apiMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/auth/login/");
    expect(request.method).toBe("POST");
    expect(JSON.parse(String(request.body))).toEqual({
      identifier: "approved@example.com",
      password: "SafePassphrase!548"
    });
    expect(replaceMock).toHaveBeenCalledWith("/my-day");
    expect(replaceMock.mock.calls.flat().join(" ")).not.toContain("SafePassphrase!548");
  });

  it("показывает понятную ошибку при неверных данных", async () => {
    apiMock.mockRejectedValue(new Error("Неверный логин или пароль."));
    const { container } = render(<LoginPage />);
    fireEvent.submit(container.querySelector("form")!);

    expect((await screen.findByRole("alert")).textContent).toContain("Неверный логин или пароль.");
    expect(replaceMock).not.toHaveBeenCalled();
  });
});
