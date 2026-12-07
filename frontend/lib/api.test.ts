import { beforeEach, describe, expect, it, vi } from "vitest";

import { api, ApiError, prepareCsrf } from "./api";

describe("api", () => {
  beforeEach(() => {
    document.cookie = "csrftoken=; Max-Age=0; Path=/";
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("получает CSRF-cookie и отправляет сессионный POST с X-CSRFToken", async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(async () => {
        document.cookie = "csrftoken=csrf-test-token; Path=/";
        return new Response(JSON.stringify({ detail: "CSRF cookie set." }), { status: 200 });
      })
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "pending" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    await api("/api/auth/register/", {
      method: "POST",
      body: JSON.stringify({ username: "maria", password: "secret-value" })
    });

    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/auth/csrf/", expect.objectContaining({
      credentials: "include",
      cache: "no-store",
      signal: expect.any(AbortSignal)
    }));
    const [url, request] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/auth/register/");
    expect(url).not.toContain("secret-value");
    expect(request.credentials).toBe("include");
    expect(new Headers(request.headers).get("X-CSRFToken")).toBe("csrf-test-token");
    expect(new Headers(request.headers).get("Content-Type")).toBe("application/json");
  });

  it("использует новый CSRF-cookie после ротации при входе", async () => {
    document.cookie = "csrftoken=before-login; Path=/";
    const fetchMock = vi.fn()
      .mockImplementationOnce(async () => {
        document.cookie = "csrftoken=after-login; Path=/";
        return new Response(JSON.stringify({ status: "approved" }), { status: 200 });
      })
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    await api("/api/auth/login/", { method: "POST", body: "{}" });
    await api("/api/auth/logout/", { method: "POST", body: "{}" });

    const loginHeaders = new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers);
    const logoutHeaders = new Headers((fetchMock.mock.calls[1][1] as RequestInit).headers);
    expect(loginHeaders.get("X-CSRFToken")).toBe("before-login");
    expect(logoutHeaders.get("X-CSRFToken")).toBe("after-login");
  });

  it("показывает понятную ошибку, если CSRF endpoint недоступен", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 502 })));

    await expect(prepareCsrf()).rejects.toMatchObject({
      status: 502,
      message: "Не удалось подготовить защищённый запрос. Обновите страницу и попробуйте снова."
    } satisfies Partial<ApiError>);
  });

  it("прерывает зависший запрос и возвращает понятную ошибку вместо вечной загрузки", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_path: string, options: RequestInit) => new Promise((_resolve, reject) => {
      options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    })));

    const request = prepareCsrf();
    const rejection = expect(request).rejects.toMatchObject({
      status: 0,
      message: "Сервер не ответил за 20 секунд. Проверьте подключение к Wi-Fi и повторите попытку."
    } satisfies Partial<ApiError>);
    await vi.advanceTimersByTimeAsync(20_000);
    await rejection;
  });

  it("обновляет CSRF и один раз повторяет POST после CSRF 403", async () => {
    document.cookie = "csrftoken=stale-token; Path=/";
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("CSRF verification failed", {
        status: 403,
        headers: { "Content-Type": "text/html" }
      }))
      .mockImplementationOnce(async () => {
        document.cookie = "csrftoken=fresh-cookie; Path=/";
        return new Response(JSON.stringify({ csrfToken: "fresh-masked-token" }), { status: 200 });
      })
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "pending" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    await api("/api/auth/register/", { method: "POST", body: "{}" });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1][0]).toBe("/api/auth/csrf/");
    const retryHeaders = new Headers((fetchMock.mock.calls[2][1] as RequestInit).headers);
    expect(retryHeaders.get("X-CSRFToken")).toBe("fresh-masked-token");
  });

  it("не подменяет multipart boundary при загрузке изображения", async () => {
    document.cookie = "csrftoken=upload-token; Path=/";
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ url: "/media/notes/1/image.png" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const body = new FormData();
    body.append("image", new File(["image"], "image.png", { type: "image/png" }));

    await api("/api/notes/1/images/", { method: "POST", body });

    const headers = new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers);
    expect(headers.get("Content-Type")).toBeNull();
    expect(headers.get("X-CSRFToken")).toBe("upload-token");
  });
});
