"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import { AuthLayout } from "@/components/AuthLayout";
import { api, errorMessage } from "@/lib/api";
import { useCsrf } from "@/lib/useCsrf";

export default function RegisterPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const { csrfToken, csrfError } = useCsrf();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "");
    try {
      await api("/api/auth/register/", {
        method: "POST",
        body: JSON.stringify({
          username: data.get("username"),
          email,
          first_name: data.get("first_name"),
          password: data.get("password"),
          password_confirm: data.get("password_confirm")
        })
      });
      router.replace("/waiting");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <div className="form-card">
        <span className="eyebrow">Новый аккаунт</span>
        <h2>Начните свой DayFlow</h2>
        <p>Создайте заявку. После проверки администратором вы получите доступ к личному пространству.</p>
        <form action="/api/auth/register/" method="post" onSubmit={handleSubmit}>
          <input type="hidden" name="csrfmiddlewaretoken" value={csrfToken} />
          <div className="field">
            <label htmlFor="first_name">Как к вам обращаться</label>
            <input id="first_name" name="first_name" autoComplete="given-name" />
          </div>
          <div className="field">
            <label htmlFor="username">Имя пользователя</label>
            <input id="username" name="username" autoComplete="username" required />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div className="field">
            <label htmlFor="password">Пароль</label>
            <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          </div>
          <div className="field">
            <label htmlFor="password_confirm">Повторите пароль</label>
            <input id="password_confirm" name="password_confirm" type="password" autoComplete="new-password" minLength={8} required />
          </div>
          {(error || csrfError) && <div className="error-box" role="alert">{error || csrfError}</div>}
          <button type="submit" className="primary-button" disabled={loading || !csrfToken}>{loading ? "Отправляем…" : "Отправить заявку"}</button>
        </form>
        <div className="form-link">Уже зарегистрированы? <Link href="/login">Войти</Link></div>
      </div>
    </AuthLayout>
  );
}
