"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import { AuthLayout } from "@/components/AuthLayout";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useCsrf } from "@/lib/useCsrf";

export default function LoginPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { csrfToken, csrfError } = useCsrf();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const identifier = String(data.get("identifier") ?? "");
    try {
      await api("/api/auth/login/", {
        method: "POST",
        body: JSON.stringify({ identifier, password: data.get("password") })
      });
      router.replace("/my-day");
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 403 && typeof caught.data.status === "string") {
        router.replace("/waiting");
        return;
      }
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <div className="form-card">
        <span className="eyebrow">С возвращением</span>
        <h2>Войдите в DayFlow</h2>
        <p>Ваше пространство уже ждёт. Продолжим с того места, где остановились.</p>
        <form action="/api/auth/login/" method="post" onSubmit={handleSubmit}>
          <input type="hidden" name="csrfmiddlewaretoken" value={csrfToken} />
          <div className="field">
            <label htmlFor="identifier">Email или имя пользователя</label>
            <input id="identifier" name="identifier" autoComplete="username" required autoFocus />
          </div>
          <div className="field">
            <label htmlFor="password">Пароль</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          {(error || csrfError) && <div className="error-box" role="alert">{error || csrfError}</div>}
          <button type="submit" className="primary-button" disabled={loading || !csrfToken}>{loading ? "Проверяем…" : "Войти"}</button>
        </form>
        <div className="form-link">Ещё нет аккаунта? <Link href="/register">Подать заявку</Link></div>
      </div>
    </AuthLayout>
  );
}
