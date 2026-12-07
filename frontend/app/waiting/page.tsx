"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useState } from "react";

import { AuthLayout } from "@/components/AuthLayout";
import { api, errorMessage } from "@/lib/api";

const statusText: Record<string, string> = {
  pending: "Заявка ожидает решения администратора.",
  approved: "Заявка одобрена — теперь можно войти.",
  rejected: "К сожалению, заявка отклонена.",
  blocked: "Аккаунт заблокирован. Обратитесь к администратору."
};

function WaitingContent() {
  const params = useSearchParams();
  const [applicationStatus, setApplicationStatus] = useState("pending");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const data = new FormData(event.currentTarget);
    try {
      const result = await api<{ status: string }>("/api/auth/status/", {
        method: "POST",
        body: JSON.stringify({ identifier: data.get("identifier"), password: data.get("password") })
      });
      setApplicationStatus(result.status);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <div className="form-card">
        <span className="status-chip">{applicationStatus === "approved" ? "Доступ открыт" : "Заявка принята"}</span>
        <h2>{applicationStatus === "approved" ? "Добро пожаловать" : "Немного терпения"}</h2>
        <p>{statusText[applicationStatus] ?? statusText.pending} Статус можно безопасно проверить с помощью пароля.</p>
        {applicationStatus === "approved" ? (
          <Link className="primary-button" style={{ display: "block", textAlign: "center", textDecoration: "none" }} href="/login">Перейти ко входу</Link>
        ) : (
          <form onSubmit={check}>
            <div className="field">
              <label htmlFor="identifier">Email или имя пользователя</label>
              <input id="identifier" name="identifier" defaultValue={params.get("email") ?? ""} required />
            </div>
            <div className="field">
              <label htmlFor="password">Пароль</label>
              <input id="password" name="password" type="password" autoComplete="current-password" required />
            </div>
            {error && <div className="error-box" role="alert">{error}</div>}
            <button className="primary-button" disabled={loading}>{loading ? "Проверяем…" : "Проверить статус"}</button>
          </form>
        )}
        <div className="form-link"><Link href="/login">Вернуться ко входу</Link></div>
      </div>
    </AuthLayout>
  );
}

export default function WaitingPage() {
  return <Suspense><WaitingContent /></Suspense>;
}

