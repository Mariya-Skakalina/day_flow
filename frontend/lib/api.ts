export type ApiErrorData = { detail?: string; [key: string]: unknown };

export class ApiError extends Error {
  constructor(public status: number, public data: ApiErrorData) {
    super(typeof data.detail === "string" ? data.detail : "Не удалось выполнить запрос.");
  }
}

let csrfTokenCache = "";
let csrfCookieSnapshot = "";
const REQUEST_TIMEOUT_MS = 20_000;

function cookie(name: string) {
  if (typeof document === "undefined") return "";
  const item = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.split("=").slice(1).join("=")) : "";
}

async function requestJson(path: string, options: RequestInit): Promise<{ response: Response; data: ApiErrorData | null }> {
  const controller = new AbortController();
  let timedOut = false;
  const sourceSignal = options.signal;
  const forwardAbort = () => controller.abort(sourceSignal?.reason);
  if (sourceSignal?.aborted) forwardAbort();
  else sourceSignal?.addEventListener("abort", forwardAbort, { once: true });
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(path, { ...options, signal: controller.signal });
    const data = response.status === 204 ? null : await response.json().catch(() => ({} as ApiErrorData));
    return { response, data: data as ApiErrorData | null };
  } catch {
    if (timedOut) {
      throw new ApiError(0, { detail: "Сервер не ответил за 20 секунд. Проверьте подключение к Wi-Fi и повторите попытку." });
    }
    throw new ApiError(0, { detail: "Не удалось связаться с сервером. Проверьте подключение и повторите попытку." });
  } finally {
    clearTimeout(timeout);
    sourceSignal?.removeEventListener("abort", forwardAbort);
  }
}

export async function prepareCsrf(): Promise<string> {
  const { response, data } = await requestJson("/api/auth/csrf/", { credentials: "include", cache: "no-store" });
  if (!response.ok) {
    throw new ApiError(response.status, { detail: "Не удалось подготовить защищённый запрос. Обновите страницу и попробуйте снова." });
  }
  const token = data && typeof data.csrfToken === "string" ? data.csrfToken : cookie("csrftoken");
  if (!token) {
    throw new ApiError(0, { detail: "Браузер не принял CSRF-cookie. Разрешите cookie для DayFlow и повторите попытку." });
  }
  csrfTokenCache = token;
  csrfCookieSnapshot = cookie("csrftoken");
  return token;
}

async function csrfToken() {
  const currentCookie = cookie("csrftoken");
  if (currentCookie && currentCookie !== csrfCookieSnapshot) {
    csrfTokenCache = currentCookie;
    csrfCookieSnapshot = currentCookie;
  }
  return csrfTokenCache || currentCookie || prepareCsrf();
}

async function performRequest(path: string, options: RequestInit, headers: Headers) {
  return requestJson(path, { ...options, headers, credentials: "include", cache: "no-store" });
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (options.body && !(typeof FormData !== "undefined" && options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers.set("X-CSRFToken", await csrfToken());

  let { response, data } = await performRequest(path, options, headers);

  // A CSRF rejection happens before the Django view and therefore is not a
  // JSON API error. Refresh the cookie/token once and safely repeat the POST.
  if (!response.ok && response.status === 403 && data && Object.keys(data as object).length === 0 && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    headers.set("X-CSRFToken", await prepareCsrf());
    ({ response, data } = await performRequest(path, options, headers));
  }

  if (data && typeof data === "object" && "csrfToken" in data && typeof data.csrfToken === "string") {
    csrfTokenCache = data.csrfToken;
    csrfCookieSnapshot = cookie("csrftoken");
  }
  if (!response.ok) throw new ApiError(response.status, data as ApiErrorData);
  return data as T;
}

export function errorMessage(error: unknown) {
  if (!(error instanceof ApiError)) return "Произошла непредвиденная ошибка.";
  if (error.data && typeof error.data === "object") {
    const first = Object.values(error.data).flat().find((value) => typeof value === "string");
    if (typeof first === "string") return first;
  }
  return error.message;
}
