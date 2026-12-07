"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";

import { EmptyState, PageHeader } from "@/components/DashboardPrimitives";
import { api, errorMessage } from "@/lib/api";
import { LanguageFolder } from "@/lib/flashcards";

export function LanguageFoldersWorkspace() {
  const [folders, setFolders] = useState<LanguageFolder[]>([]);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => { setLoading(true); setError(""); try { setFolders(await api<LanguageFolder[]>("/api/flashcards/folders/")); } catch (caught) { setError(errorMessage(caught)); } finally { setLoading(false); } }, []);
  useEffect(() => { const timer = window.setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);

  async function create(event: FormEvent) {
    event.preventDefault(); if (!name.trim()) return;
    try { await api("/api/flashcards/folders/", { method: "POST", body: JSON.stringify({ name }) }); setName(""); load(); } catch (caught) { setError(errorMessage(caught)); }
  }
  async function rename(folder: LanguageFolder) {
    const next = window.prompt("Новое название папки", folder.name)?.trim(); if (!next || next === folder.name) return;
    try { await api(`/api/flashcards/folders/${folder.id}/`, { method: "PATCH", body: JSON.stringify({ name: next }) }); load(); } catch (caught) { setError(errorMessage(caught)); }
  }
  async function remove(folder: LanguageFolder) {
    if (!window.confirm(`Удалить папку «${folder.name}» и все её карточки?`)) return;
    try { await api(`/api/flashcards/folders/${folder.id}/`, { method: "DELETE" }); load(); } catch (caught) { setError(errorMessage(caught)); }
  }

  return <div className="flash-workspace">
    <PageHeader eyebrow="Самостоятельное изучение" title="Карточки" description="Создавайте собственные языковые словари и занимайтесь в удобном ритме." />
    <form className="folder-create" onSubmit={create}><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Название языка или папки" aria-label="Название языковой папки" maxLength={100} /><button>＋ Создать папку</button></form>
    {error && <div className="flash-alert" role="alert">{error}<button onClick={load}>Повторить</button></div>}
    {loading ? <div className="flash-loading">Открываем ваши языки…</div> : folders.length ? <section className="language-folder-grid" aria-label="Языковые папки">{folders.map((folder) => <article className="language-folder-card" key={folder.id}>
      <div className="folder-symbol" aria-hidden="true">文</div><Link href={`/flashcards/${folder.id}`}><h2>{folder.name}</h2><p>{folder.total_count} карточек</p></Link>
      <dl><div><dt>Изучаю</dt><dd>{folder.learning_count}</dd></div><div><dt>Повторяю</dt><dd>{folder.review_count}</dd></div><div><dt>Архив</dt><dd>{folder.archived_count}</dd></div></dl>
      <div className="folder-actions"><button onClick={() => rename(folder)}>Переименовать</button><button onClick={() => remove(folder)}>Удалить</button></div>
    </article>)}</section> : <EmptyState title="Языковых папок пока нет" description="Создайте первую папку — например, для английского, китайского или любого другого языка." />}
  </div>;
}
