"use client";

import Link from "next/link";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { EmptyState } from "@/components/DashboardPrimitives";
import { LeisureCard } from "@/components/LeisureCard";
import { LeisureItemForm } from "@/components/LeisureItemForm";
import { api, errorMessage } from "@/lib/api";
import { LeisureItem, LeisureRecommendation, LeisureStatus, LeisureTag, mediaUrl, STATUSES } from "@/lib/leisure";

export function LeisureDetail() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<LeisureItem | null>(null);
  const [recommendations, setRecommendations] = useState<LeisureRecommendation[]>([]);
  const [tags, setTags] = useState<LeisureTag[]>([]);
  const [hideWatched, setHideWatched] = useState(false);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadItem = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [entry, known] = await Promise.all([api<LeisureItem>(`/api/leisure/items/${params.id}/`), api<LeisureTag[]>("/api/leisure/tags/")]);
      setItem(entry); setTags(known);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setLoading(false); }
  }, [params.id]);

  const loadRecommendations = useCallback(async () => {
    if (!params.id) return;
    try { setRecommendations(await api<LeisureRecommendation[]>(`/api/leisure/items/${params.id}/recommendations/?hide_watched=${hideWatched}`)); }
    catch (caught) { setError(errorMessage(caught)); }
  }, [hideWatched, params.id]);

  useEffect(() => { const timer = window.setTimeout(loadItem, 0); return () => window.clearTimeout(timer); }, [loadItem]);
  useEffect(() => { const timer = window.setTimeout(loadRecommendations, 0); return () => window.clearTimeout(timer); }, [loadRecommendations]);

  async function patch(data: Partial<LeisureItem>) {
    if (!item) return;
    try { const updated = await api<LeisureItem>(`/api/leisure/items/${item.id}/`, { method: "PATCH", body: JSON.stringify(data) }); setItem(updated); await loadRecommendations(); }
    catch (caught) { setError(errorMessage(caught)); }
  }

  async function toggleRecommendation(entry: LeisureItem) {
    try {
      await api(`/api/leisure/items/${entry.id}/`, { method: "PATCH", body: JSON.stringify({ is_favorite: !entry.is_favorite }) });
      await loadRecommendations();
    } catch (caught) { setError(errorMessage(caught)); }
  }

  async function remove() {
    if (!item || !window.confirm(`Удалить «${item.title}» без возможности восстановления?`)) return;
    try { await api(`/api/leisure/items/${item.id}/`, { method: "DELETE" }); router.push("/leisure"); }
    catch (caught) { setError(errorMessage(caught)); }
  }

  if (loading) return <div className="leisure-loading">Открываем историю…</div>;
  if (!item) return <div className="leisure-workspace"><div className="leisure-alert" role="alert">{error || "Произведение не найдено."}</div><Link href="/leisure">← Вернуться в каталог</Link></div>;

  return <div className="leisure-workspace leisure-detail">
    <div className="leisure-detail-nav"><Link href="/leisure">← Мой отдых</Link><div><button onClick={() => setEditing(true)}>Редактировать</button><button className="danger" onClick={remove}>Удалить</button></div></div>
    {error && <div className="leisure-alert" role="alert">{error}</div>}
    <section className="leisure-hero">
      {item.cover_url ? <Image className="leisure-detail-cover" src={mediaUrl(item.cover_url)} alt={`Обложка «${item.title}»`} width={400} height={550} unoptimized /> : <span className="leisure-detail-cover leisure-placeholder"><b>✦</b><small>DayFlow</small></span>}
      <div className="leisure-hero-copy">
        <span className={`leisure-status status-${item.status}`}>{item.status_label}</span>
        <h1>{item.title}</h1>
        {item.alternative_names.length > 0 && <p className="leisure-alternatives">{item.alternative_names.join(" · ")}</p>}
        <p className="leisure-meta">{[item.format_label, item.country, item.release_year].filter(Boolean).join(" · ") || "Подробности можно добавить позже"}</p>
        <div className="leisure-detail-tags">{item.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
        <div className="leisure-quick-edit">
          <label>Статус <select value={item.status} onChange={(e) => patch({ status: e.target.value as LeisureStatus })}>{STATUSES.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</select></label>
          <label>Текущая серия <input type="number" min="0" max={item.total_episodes ?? undefined} value={item.current_episode ?? ""} onChange={(e) => patch({ current_episode: e.target.value ? Number(e.target.value) : null })} /></label>
          <button className={`leisure-favorite-button ${item.is_favorite ? "is-active" : ""}`} onClick={() => patch({ is_favorite: !item.is_favorite })}>♡ {item.is_favorite ? "В избранном" : "В избранное"}</button>
        </div>
      </div>
      <aside className="leisure-score"><span>Личная оценка</span><strong>{item.rating ?? "—"}</strong><small>{item.rating ? "из 10" : "не указана"}</small>{item.total_episodes && <p>{item.current_episode ?? 0} / {item.total_episodes} серий</p>}</aside>
    </section>
    <div className="leisure-detail-grid">
      <section className="workspace-panel tone-paper"><h2>Описание</h2>{item.description ? <p className="leisure-long-copy">{item.description}</p> : <p className="leisure-muted">Описание пока не добавлено.</p>}</section>
      <section className="workspace-panel tone-lilac"><h2>Личный комментарий</h2>{item.comment ? <p className="leisure-long-copy">{item.comment}</p> : <p className="leisure-muted">Здесь можно сохранить впечатления после просмотра.</p>}</section>
    </div>
    {item.watch_links.length > 0 && <section className="workspace-panel tone-peach leisure-links"><h2>Где смотреть</h2><div>{item.watch_links.map((link, index) => <a key={link} href={link} target="_blank" rel="noreferrer">Ссылка {index + 1} ↗</a>)}</div></section>}
    <section className="workspace-panel tone-olive leisure-recommendations">
      <div className="leisure-recommendations-head"><div><h2>Похожие истории</h2><p>По совпадению ваших тегов</p></div><label><input type="checkbox" checked={hideWatched} onChange={(e) => setHideWatched(e.target.checked)} /> Скрыть просмотренное</label></div>
      {recommendations.length ? <div className="leisure-grid recommendation-grid">{recommendations.map((entry) => <LeisureCard key={entry.id} item={entry} onFavorite={toggleRecommendation} extra={<div className="recommendation-match"><b>{entry.matching_count} общих</b><span>{entry.common_tags.join(" · ")}</span></div>} />)}</div> : <EmptyState compact title="Пока нет похожих историй в вашей коллекции" description="Добавьте общие теги — рекомендации появятся автоматически." />}
    </section>
    {editing && <LeisureItemForm item={item} knownTags={tags.map((tag) => tag.name)} onClose={() => setEditing(false)} onSaved={(saved) => { setItem(saved); setEditing(false); loadRecommendations(); }} />}
  </div>;
}
