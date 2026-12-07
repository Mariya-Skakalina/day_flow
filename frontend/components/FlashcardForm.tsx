"use client";

import { FormEvent, useState } from "react";

import { api, errorMessage } from "@/lib/api";
import { CardStatus, LanguageCard, splitVariants, STATUS_LABELS } from "@/lib/flashcards";

export function FlashcardForm({ folderId, card, onClose, onSaved }: { folderId: number; card?: LanguageCard | null; onClose: () => void; onSaved: () => void }) {
  const [term, setTerm] = useState(card?.term ?? "");
  const [translation, setTranslation] = useState(card?.translation ?? "");
  const [alternativeTerms, setAlternativeTerms] = useState(card?.alternative_terms.join("\n") ?? "");
  const [alternativeTranslations, setAlternativeTranslations] = useState(card?.alternative_translations.join("\n") ?? "");
  const [pronunciation, setPronunciation] = useState(card?.pronunciation ?? "");
  const [example, setExample] = useState(card?.example ?? "");
  const [comment, setComment] = useState(card?.comment ?? "");
  const [status, setStatus] = useState<CardStatus>(card?.status ?? "learning");
  const [image, setImage] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      const body = { folder: folderId, term, translation, alternative_terms: splitVariants(alternativeTerms), alternative_translations: splitVariants(alternativeTranslations), pronunciation, example, comment, status };
      const saved = await api<LanguageCard>(card ? `/api/flashcards/cards/${card.id}/` : "/api/flashcards/cards/", { method: card ? "PATCH" : "POST", body: JSON.stringify(body) });
      if (card?.image_url && removeImage) await api(`/api/flashcards/cards/${saved.id}/image/`, { method: "DELETE" });
      if (image) {
        const data = new FormData(); data.append("image", image);
        await api(`/api/flashcards/cards/${saved.id}/image/`, { method: "POST", body: data });
      }
      onSaved();
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setSaving(false); }
  }

  return <div className="flash-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="flash-modal flash-card-form" onSubmit={submit} aria-label={card ? "Редактирование карточки" : "Добавление карточки"}>
      <header><div><span>Языковая карточка</span><h2>{card ? "Редактировать карточку" : "Новая карточка"}</h2></div><button type="button" onClick={onClose} aria-label="Закрыть">×</button></header>
      <div className="flash-form-grid">
        <label>Слово или выражение<input required autoFocus maxLength={300} value={term} onChange={(e) => setTerm(e.target.value)} /></label>
        <label>Перевод на русский<input required maxLength={500} value={translation} onChange={(e) => setTranslation(e.target.value)} /></label>
        <label>Допустимые варианты написания<textarea rows={2} value={alternativeTerms} onChange={(e) => setAlternativeTerms(e.target.value)} placeholder="По одному на строку" /></label>
        <label>Допустимые варианты перевода<textarea rows={2} value={alternativeTranslations} onChange={(e) => setAlternativeTranslations(e.target.value)} placeholder="По одному на строку" /></label>
        <label>Транскрипция или произношение<input maxLength={300} value={pronunciation} onChange={(e) => setPronunciation(e.target.value)} /></label>
        <label>Статус<select value={status} onChange={(e) => setStatus(e.target.value as CardStatus)}>{Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="span-2">Пример употребления<textarea rows={3} value={example} onChange={(e) => setExample(e.target.value)} /></label>
        <label className="span-2">Личный комментарий<textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
        <label>Изображение<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImage(e.target.files?.[0] ?? null)} /></label>
        {card?.image_url && <label className="flash-check"><input type="checkbox" checked={removeImage} onChange={(e) => setRemoveImage(e.target.checked)} />Удалить текущее изображение</label>}
      </div>
      {error && <p className="flash-error" role="alert">{error}</p>}
      <footer><button type="button" className="secondary" onClick={onClose}>Отмена</button><button disabled={saving}>{saving ? "Сохраняем…" : "Сохранить"}</button></footer>
    </form>
  </div>;
}
