import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RegisterPage from "./page";

const { apiMock, replaceMock } = vi.hoisted(() => ({
  apiMock: vi.fn(),
  replaceMock: vi.fn()
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: replaceMock })
}));

vi.mock("@/lib/api", () => ({
  api: apiMock,
  errorMessage: (error: unknown) => error instanceof Error ? error.message : "Ошибка регистрации."
}));

vi.mock("@/lib/useCsrf", () => ({
  useCsrf: () => ({ csrfToken: "csrf-test-token", csrfError: "" })
}));

describe("RegisterPage", () => {
  beforeEach(() => {
    apiMock.mockReset();
    replaceMock.mockReset();
  });

  afterEach(cleanup);

  it("отправляет JSON POST в API и не помещает пароль в URL", async () => {
    apiMock.mockResolvedValue({ status: "pending" });
    const user = userEvent.setup();
    const { container } = render(<RegisterPage />);
    const form = container.querySelector("form");

    expect(form?.method).toBe("post");
    expect(form?.getAttribute("action")).toBe("/api/auth/register/");
    expect(container.querySelector<HTMLInputElement>('input[name="csrfmiddlewaretoken"]')?.value).toBe("csrf-test-token");

    await user.type(screen.getByLabelText("Как к вам обращаться"), "Мария");
    await user.type(screen.getByLabelText("Имя пользователя"), "maria");
    await user.type(screen.getByLabelText("Email"), "maria@example.com");
    await user.type(screen.getByLabelText("Пароль"), "SafePassphrase!548");
    await user.type(screen.getByLabelText("Повторите пароль"), "SafePassphrase!548");
    fireEvent.submit(form!);

    await waitFor(() => expect(apiMock).toHaveBeenCalledOnce());
    const [path, request] = apiMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/auth/register/");
    expect(request.method).toBe("POST");
    expect(JSON.parse(String(request.body))).toEqual({
      username: "maria",
      email: "maria@example.com",
      first_name: "Мария",
      password: "SafePassphrase!548",
      password_confirm: "SafePassphrase!548"
    });
    expect(replaceMock).toHaveBeenCalledWith("/waiting");
    expect(replaceMock.mock.calls.flat().join(" ")).not.toContain("SafePassphrase!548");
  });

  it("показывает ошибку API и не перенаправляет", async () => {
    apiMock.mockRejectedValue(new Error("Пользователь с таким email уже существует."));
    const { container } = render(<RegisterPage />);
    fireEvent.submit(container.querySelector("form")!);

    expect((await screen.findByRole("alert")).textContent).toContain("Пользователь с таким email уже существует.");
    expect(replaceMock).not.toHaveBeenCalled();
  });
});
