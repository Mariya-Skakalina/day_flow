import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const BACKEND_TIMEOUT_MS = 20_000;
const REQUEST_HEADERS = [
  "accept",
  "accept-language",
  "content-type",
  "cookie",
  "origin",
  "referer",
  "user-agent",
  "x-csrftoken"
] as const;
const RESPONSE_HEADERS = ["allow", "content-disposition", "content-type", "location", "vary"] as const;

type RouteContext = { params: Promise<{ path: string[] }> };

function backendBaseUrl() {
  return (process.env.BACKEND_URL ?? "http://backend:8000").replace(/\/$/, "");
}

function copySetCookie(source: Headers, target: Headers) {
  const cookieHeaders = source as Headers & { getSetCookie?: () => string[] };
  const values = cookieHeaders.getSetCookie?.() ?? [];
  if (values.length) {
    values.forEach((value) => target.append("set-cookie", value));
    return;
  }
  const value = source.get("set-cookie");
  if (value) target.append("set-cookie", value);
}

async function proxy(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  const target = new URL(`${backendBaseUrl()}/api/${path.map(encodeURIComponent).join("/")}/`);
  target.search = request.nextUrl.search;

  const headers = new Headers();
  REQUEST_HEADERS.forEach((name) => {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  });
  headers.set("x-forwarded-host", request.headers.get("host") ?? request.nextUrl.host);
  headers.set("x-forwarded-proto", request.nextUrl.protocol.replace(":", ""));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);

  try {
    const body = ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer();
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal
    });
    const responseHasNoBody = request.method === "HEAD" || [204, 205, 304].includes(upstream.status);
    const responseBody = responseHasNoBody ? null : await upstream.arrayBuffer();
    const responseHeaders = new Headers();
    RESPONSE_HEADERS.forEach((name) => {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    });
    copySetCookie(upstream.headers, responseHeaders);

    return new NextResponse(responseBody, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders
    });
  } catch (error) {
    const timedOut = controller.signal.aborted;
    console.error(`[api-proxy] ${request.method} ${request.nextUrl.pathname}: ${timedOut ? "timeout" : "upstream unavailable"}`);
    return NextResponse.json(
      { detail: timedOut
        ? "Сервер не ответил вовремя. Проверьте подключение к Wi-Fi и повторите попытку."
        : "Сервер временно недоступен. Повторите попытку." },
      { status: timedOut ? 504 : 502 }
    );
  } finally {
    clearTimeout(timeout);
  }
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
export const OPTIONS = proxy;
