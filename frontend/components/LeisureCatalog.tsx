"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

import { EmptyState, PageHeader } from "@/components/DashboardPrimitives";
import { LeisureCard } from "@/components/LeisureCard";
import { LeisureItemForm } from "@/components/LeisureItemForm";
import { api, errorMessage } from "@/lib/api";
import { FORMATS, LeisureItem, LeisureStatus, LeisureTag, STATUSES } from "@/lib/leisure";

type QuickFilter = "all" | LeisureStatus | "favorite";

export function LeisureCatalog() {
  const [items, setItems] = useState<LeisureItem[]>([]);
  const [tags, setTags] = useState<LeisureTag[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<LeisureItem | null | undefined>(undefined);
  const [quick, setQuick] = useState<QuickFilter>("all");
  const [search, setSearch] = useState("");
  const [format, setFormat] = useState("");
  const [country, setCountry] = useState("");
  const [rating, setRating] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const [tagMode, setTagMode] = useState<"and" | "or">("and");
  const [sort, setSort] = useState("created_desc");

  const params = useMemo(() => {
    const value = new URLSearchParams();
    if (search.trim()) value.set("q", search.trim());
    if (quick === "favorite") value.set("favorite", "true");
    else if (quick !== "all") value.set("status", quick);
    if (format) value.set("format", format);
    if (country.trim()) value.set("country", country.trim());
    if (rating) value.set("rating_min", rating);
    selectedTags.forEach((tag) => value.append("tag", tag));
    value.set("tag_mode", tagMode);
    value.set("sort", sort);
    return value.toString();
  }, [country, format, quick, rating, search, selectedTags, sort, tagMode]);

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setItems(await api<LeisureItem[]>(`/api/leisure/items/?${params}`)); }
    catch (caught) { setError(errorMessage(caught)); }
    finally { setLoading(false); }
  }, [params]);

  const loadTags = useCallback(async () => {
    try { setTags(await api<LeisureTag[]>("/api/leisure/tags/")); }
    catch { /* Catalog remains usable if autocomplete is temporarily unavailable. */ }
  }, []);

  useEffect(() => { const timer = window.setTimeout(load, 220); return () => window.clearTimeout(timer); }, [load]);
  useEffect(() => { const timer = window.setTimeout(loadTags, 0); return () => window.clearTimeout(timer); }, [loadTags]);

  async function toggleFavorite(item: LeisureItem) {
    try {
      const updated = await api<LeisureItem>(`/api/leisure/items/${item.id}/`, { method: "PATCH", body: JSON.stringify({ is_favorite: !item.is_favorite }) });
      if (quick === "favorite" && !updated.is_favorite) setItems((current) => current.filter((entry) => entry.id !== item.id));
      else setItems((current) => current.map((entry) => entry.id === updated.id ? updated : entry));
    } catch (caught) { setError(errorMessage(caught)); }
  }

  function addTag(event: FormEvent) {
    event.preventDefault();
    const value = tagDraft.trim();
    if (value && !selectedTags.some((tag) => tag.toLocaleLowerCase("ru-RU") === value.toLocaleLowerCase("ru-RU"))) setSelectedTags((current) => [...current, value]);
    setTagDraft("");
  }

  async function renameTag(tag: LeisureTag) {
    const name = window.prompt("Новое название тега", tag.name)?.trim();
    if (!name || name === tag.name) return;
    try { await api(`/api/leisure/tags/${tag.id}/`, { method: "PATCH", body: JSON.stringify({ name }) }); await Promise.all([loadTags(), load()]); }
    catch (caught) { setError(errorMessage(caught)); }
  }

  async function removeTag(tag: LeisureTag) {
    if (!window.confirm(`Удалить тег «${tag.name}» из всех произведений?`)) return;
    try { await api(`/api/leisure/tags/${tag.id}/`, { method: "DELETE" }); setSelectedTags((current) => current.filter((name) => name !== tag.name)); await Promise.all([loadTags(), load()]); }
    catch (caught) { setError(errorMessage(caught)); }
  }

  const quickFilters: { value: QuickFilter; label: string }[] = [{ value: "all", label: "Все" }, ...STATUSES, { value: "favorite", label: "Избранное" }];

  return <div className="leisure-workspace">
    <PageHeader eyebrow="Личная коллекция" title="Мой отдых" description="Фильмы, сериалы и истории, к которым хочется вернуться." aside={<button className="leisure-add" onClick={() => setEditing(null)}>＋ Добавить</button>} />
    <section className="leisure-controls" aria-label="Поиск и фильтры">
      <div className="leisure-quick-filters">{quickFilters.map((filter) => <button key={filter.value} className={quick === filter.value ? "is-active" : ""} onClick={() => setQuick(filter.value)}>{filter.label}</button>)}</div>
      <div className="leisure-filter-grid">
        <label className="leisure-search"><span aria-hidden="true">⌕</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по названию, описанию или тегам" aria-label="Поиск" /></label>
        <select aria-label="Формат" value={format} onChange={(e) => setFormat(e.target.value)}><option value="">Все форматы</option>{FORMATS.filter((entry) => entry.value).map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}</select>
        <input aria-label="Страна" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Страна" />
        <select aria-label="Минимальная оценка" value={rating} onChange={(e) => setRating(e.target.value)}><option value="">Любая оценка</option>{[10,9,8,7,6,5,4,3,2,1].map((value) => <option key={value} value={value}>От {value}</option>)}</select>
        <select aria-label="Сортировка" value={sort} onChange={(e) => setSort(e.target.value)}><option value="created_desc">Сначала новые</option><option value="created_asc">Сначала старые</option><option value="title_asc">Название А—Я</option><option value="title_desc">Название Я—А</option><option value="rating_desc">Оценка: выше</option><option value="rating_asc">Оценка: ниже</option></select>
      </div>
      <div className="leisure-tags-filter">
        <form onSubmit={addTag}><input list="leisure-filter-tags" value={tagDraft} onChange={(e) => setTagDraft(e.target.value)} placeholder="Добавить тег в фильтр" aria-label="Тег для фильтра" /><datalist id="leisure-filter-tags">{tags.map((tag) => <option key={tag.id} value={tag.name} />)}</datalist><button>＋</button></form>
        <div>{selectedTags.map((tag) => <button key={tag} onClick={() => setSelectedTags((current) => current.filter((value) => value !== tag))}>{tag} ×</button>)}</div>
        <label>Совпадение <select value={tagMode} onChange={(e) => setTagMode(e.target.value as "and" | "or")}><option value="and">всех тегов (AND)</option><option value="or">любого тега (OR)</option></select></label>
      </div>
      {tags.length > 0 && <details className="leisure-tag-manager"><summary>Управление тегами</summary><div>{tags.map((tag) => <span key={tag.id}><b>{tag.name}</b><button onClick={() => renameTag(tag)} aria-label={`Переименовать ${tag.name}`}>✎</button><button onClick={() => removeTag(tag)} aria-label={`Удалить ${tag.name}`}>×</button></span>)}</div></details>}
    </section>
    {error && <div className="leisure-alert" role="alert"><span>{error}</span><button onClick={load}>Повторить</button></div>}
    {loading ? <div className="leisure-loading">Собираем вашу коллекцию…</div> : items.length ? <section className="leisure-grid" aria-label="Каталог произведений">{items.map((item) => <LeisureCard key={item.id} item={item} onFavorite={toggleFavorite} />)}</section> : <EmptyState title="Коллекция пока пуста" description="Добавьте первое произведение или измените условия фильтра." />}
    {editing !== undefined && <LeisureItemForm item={editing} knownTags={tags.map((tag) => tag.name)} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); loadTags(); load(); }} />}
  </div>;
}
