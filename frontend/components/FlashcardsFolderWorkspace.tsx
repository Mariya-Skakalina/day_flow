"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { EmptyState } from "@/components/DashboardPrimitives";
import { FlashcardForm } from "@/components/FlashcardForm";
import { StudySession } from "@/components/StudySession";
import { TrainingSessionView } from "@/components/TrainingSessionView";
import { api, errorMessage } from "@/lib/api";
import { CardStatus, LanguageCard, LanguageFolder, STATUS_LABELS } from "@/lib/flashcards";

export function FlashcardsFolderWorkspace() {
  const { id } = useParams<{ id: string }>();
  const [folder, setFolder] = useState<LanguageFolder | null>(null);
  const [cards, setCards] = useState<LanguageCard[]>([]);
  const [tab, setTab] = useState<CardStatus>("learning");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<LanguageCard | null | undefined>(undefined);
  const [study, setStudy] = useState(false);
  const [training, setTraining] = useState(false);

  const loadFolder = useCallback(async () => { try { setFolder(await api<LanguageFolder>(`/api/flashcards/folders/${id}/`)); } catch (caught) { setError(errorMessage(caught)); } }, [id]);
  const loadCards = useCallback(async () => {
    setLoading(true); setError("");
    const params = new URLSearchParams({ folder: id, status: tab }); if (query.trim()) params.set("q", query.trim());
    try { setCards(await api<LanguageCard[]>(`/api/flashcards/cards/?${params}`)); } catch (caught) { setError(errorMessage(caught)); } finally { setLoading(false); }
  }, [id, query, tab]);
  useEffect(() => { const timer = setTimeout(loadFolder, 0); return () => clearTimeout(timer); }, [loadFolder]);
  useEffect(() => { const timer = setTimeout(loadCards, 180); return () => clearTimeout(timer); }, [loadCards]);

  async function changeStatus(card: LanguageCard, status: CardStatus) {
    try { await api(`/api/flashcards/cards/${card.id}/`, { method: "PATCH", body: JSON.stringify({ status }) }); await Promise.all([loadCards(), loadFolder()]); } catch (caught) { setError(errorMessage(caught)); }
  }
  async function remove(card: LanguageCard) {
    if (!window.confirm(`Удалить карточку «${card.term}» без возможности восстановления?`)) return;
    try { await api(`/api/flashcards/cards/${card.id}/`, { method: "DELETE" }); await Promise.all([loadCards(), loadFolder()]); } catch (caught) { setError(errorMessage(caught)); }
  }
  function refreshed() { loadCards(); loadFolder(); }

  if (!folder && loading) return <div className="flash-loading">Открываем языковую папку…</div>;
  if (!folder) return <div className="flash-workspace"><Link href="/flashcards">← Все языки</Link><div className="flash-alert">{error || "Папка не найдена."}</div></div>;

  const count = tab === "learning" ? folder.learning_count : tab === "review" ? folder.review_count : folder.archived_count;
  return <div className="flash-workspace">
    <div className="flash-folder-header"><div><Link href="/flashcards">← Все языки</Link><span>Языковая папка</span><h1>{folder.name}</h1><p>Всего карточек: {folder.total_count}</p></div><button onClick={() => setEditing(null)}>＋ Добавить карточку</button></div>
    <div className="flash-toolbar"><div className="flash-tabs" role="tablist">{(["learning","review","archived"] as CardStatus[]).map((status) => <button key={status} role="tab" aria-selected={tab === status} className={tab === status ? "is-active" : ""} onClick={() => setTab(status)}>{STATUS_LABELS[status]} <span>{status === "learning" ? folder.learning_count : status === "review" ? folder.review_count : folder.archived_count}</span></button>)}</div><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по слову или переводу" aria-label="Поиск карточек" /></div>
    <div className="flash-section-intro"><div><h2>{STATUS_LABELS[tab]}</h2><p>{tab === "learning" ? "Знакомьтесь с новыми словами в случайном порядке." : tab === "review" ? "Проверяйте перевод письменно, когда будете готовы." : "Слова, которые временно не участвуют в обычном повторении."}</p></div>{count > 0 && (tab === "learning" ? <button onClick={() => setStudy(true)}>Начать изучение</button> : <button onClick={() => setTraining(true)}>{tab === "archived" ? "Тренировка архива" : "Начать тренировку"}</button>)}</div>
    {error && <div className="flash-alert" role="alert">{error}<button onClick={loadCards}>Повторить</button></div>}
    {loading ? <div className="flash-loading">Загружаем карточки…</div> : cards.length ? <section className="flashcard-list" aria-label={`Карточки: ${STATUS_LABELS[tab]}`}>{cards.map((card) => <article className="language-card-row" key={card.id}>
      {card.image_url ? <Image className="language-card-image" src={card.image_url} alt="" width={420} height={250} unoptimized /> : <span className="card-letter" aria-hidden="true">Aa</span>}
      <div className="card-main"><h3>{card.term}</h3>{card.pronunciation && <small>{card.pronunciation}</small>}<p>{card.translation}</p>{card.example && <blockquote>{card.example}</blockquote>}</div>
      <div className="card-row-actions"><select aria-label={`Статус ${card.term}`} value={card.status} onChange={(e) => changeStatus(card, e.target.value as CardStatus)}>{Object.entries(STATUS_LABELS).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select><details className="card-more"><summary aria-label={`Действия с карточкой ${card.term}`}>•••</summary><div><button onClick={() => setEditing(card)}>Изменить</button><button onClick={() => remove(card)}>Удалить</button></div></details></div>
    </article>)}</section> : <EmptyState title={query ? "Ничего не найдено" : `В разделе «${STATUS_LABELS[tab]}» пока нет карточек`} description={query ? "Попробуйте изменить поисковый запрос." : "Добавьте карточку или переместите её сюда вручную."} />}
    {editing !== undefined && <FlashcardForm folderId={folder.id} card={editing} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); refreshed(); }} />}
    {study && <StudySession cards={cards} onClose={() => setStudy(false)} onChanged={refreshed} />}
    {training && tab !== "learning" && <TrainingSessionView folder={folder} sourceStatus={tab} cards={cards} onClose={() => setTraining(false)} onChanged={refreshed} />}
  </div>;
}
