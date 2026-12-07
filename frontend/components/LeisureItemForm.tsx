"use client";

import { FormEvent, useState } from "react";

import { api, errorMessage } from "@/lib/api";
import { FORMATS, LeisureItem, LeisureStatus, lines, STATUSES } from "@/lib/leisure";

type Props = { item?: LeisureItem | null; knownTags: string[]; onClose: () => void; onSaved: (item: LeisureItem) => void };

export function LeisureItemForm({ item, knownTags, onClose, onSaved }: Props) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [alternativeNames, setAlternativeNames] = useState(item?.alternative_names.join("\n") ?? "");
  const [format, setFormat] = useState(item?.format ?? "");
  const [country, setCountry] = useState(item?.country ?? "");
  const [releaseYear, setReleaseYear] = useState(item?.release_year?.toString() ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [status, setStatus] = useState<LeisureStatus>(item?.status ?? "unwatched");
  const [totalEpisodes, setTotalEpisodes] = useState(item?.total_episodes?.toString() ?? "");
  const [currentEpisode, setCurrentEpisode] = useState(item?.current_episode?.toString() ?? "");
  const [rating, setRating] = useState(item?.rating?.toString() ?? "");
  const [watchLinks, setWatchLinks] = useState(item?.watch_links.join("\n") ?? "");
  const [tags, setTags] = useState(item?.tags.join(", ") ?? "");
  const [comment, setComment] = useState(item?.comment ?? "");
  const [favorite, setFavorite] = useState(item?.is_favorite ?? false);
  const [cover, setCover] = useState<File | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        title, alternative_names: lines(alternativeNames), format, country,
        release_year: releaseYear ? Number(releaseYear) : null, description, status,
        total_episodes: totalEpisodes ? Number(totalEpisodes) : null,
        current_episode: currentEpisode ? Number(currentEpisode) : null,
        rating: rating ? Number(rating) : null, watch_links: lines(watchLinks), tags: lines(tags),
        comment, is_favorite: favorite
      };
      let saved = await api<LeisureItem>(item ? `/api/leisure/items/${item.id}/` : "/api/leisure/items/", { method: item ? "PATCH" : "POST", body: JSON.stringify(payload) });
      if (item && removeCover && item.cover_url) {
        await api(`/api/leisure/items/${item.id}/cover/`, { method: "DELETE" });
        saved = { ...saved, cover_url: null };
      }
      if (cover) {
        const form = new FormData();
        form.append("cover", cover);
        const uploaded = await api<{ cover_url: string }>(`/api/leisure/items/${saved.id}/cover/`, { method: "POST", body: form });
        saved = { ...saved, cover_url: uploaded.cover_url };
      }
      onSaved(saved);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setSaving(false); }
  }

  return <div className="leisure-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="leisure-modal" onSubmit={submit} aria-label={item ? "Редактирование произведения" : "Добавление произведения"}>
      <header><div><span>Личный каталог</span><h2>{item ? "Редактировать" : "Новое произведение"}</h2></div><button type="button" onClick={onClose} aria-label="Закрыть">×</button></header>
      <div className="leisure-form-grid">
        <label className="span-2">Название <input autoFocus required maxLength={220} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Можно заполнить только это поле" /></label>
        <label className="span-2">Альтернативные названия <textarea rows={2} value={alternativeNames} onChange={(e) => setAlternativeNames(e.target.value)} placeholder="Каждое с новой строки" /></label>
        <label>Формат <select value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>{FORMATS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label>Статус <select value={status} onChange={(e) => setStatus(e.target.value as LeisureStatus)}>{STATUSES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label>Страна <input maxLength={100} value={country} onChange={(e) => setCountry(e.target.value)} /></label>
        <label>Год выхода <input type="number" min="1888" max={new Date().getFullYear() + 5} value={releaseYear} onChange={(e) => setReleaseYear(e.target.value)} /></label>
        <label>Всего серий <input type="number" min="1" value={totalEpisodes} onChange={(e) => setTotalEpisodes(e.target.value)} /></label>
        <label>Текущая серия <input type="number" min="0" value={currentEpisode} onChange={(e) => setCurrentEpisode(e.target.value)} /></label>
        <label>Личная оценка <select value={rating} onChange={(e) => setRating(e.target.value)}><option value="">Без оценки</option>{Array.from({ length: 10 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}</option>)}</select></label>
        <label>Обложка <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setCover(e.target.files?.[0] ?? null)} /></label>
        {item?.cover_url && <label className="leisure-check span-2"><input type="checkbox" checked={removeCover} onChange={(e) => setRemoveCover(e.target.checked)} /> Удалить текущую обложку</label>}
        <label className="span-2">Теги <input list="leisure-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Месть, умная героиня, счастливый финал" /><datalist id="leisure-tags">{knownTags.map((tag) => <option key={tag} value={tag} />)}</datalist><small>Разделяйте теги запятыми. Новые будут созданы автоматически.</small></label>
        <label className="span-2">Описание <textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <label className="span-2">Ссылки на просмотр <textarea rows={2} value={watchLinks} onChange={(e) => setWatchLinks(e.target.value)} placeholder="По одной ссылке на строку" /></label>
        <label className="span-2">Личный комментарий <textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
        <label className="leisure-check span-2"><input type="checkbox" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} /> Добавить в избранное</label>
      </div>
      {error && <p className="leisure-form-error" role="alert">{error}</p>}
      <footer><button type="button" className="secondary" onClick={onClose}>Отмена</button><button disabled={saving}>{saving ? "Сохраняем…" : "Сохранить"}</button></footer>
    </form>
  </div>;
}
