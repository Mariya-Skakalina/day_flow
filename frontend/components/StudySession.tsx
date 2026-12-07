"use client";

import Image from "next/image";
import { useState } from "react";

import { api, errorMessage } from "@/lib/api";
import { LanguageCard } from "@/lib/flashcards";

function shuffled(cards: LanguageCard[]) { return [...cards].sort(() => Math.random() - .5); }

export function StudySession({ cards, onClose, onChanged }: { cards: LanguageCard[]; onClose: () => void; onChanged: () => void }) {
  const [queue, setQueue] = useState(() => shuffled(cards));
  const [index, setIndex] = useState(0);
  const [known, setKnown] = useState(0);
  const [knownIds, setKnownIds] = useState<number[]>([]);
  const [error, setError] = useState("");
  const card = queue[index];

  async function answer(knows: boolean) {
    if (!card) return;
    try {
      if (knows) { await api(`/api/flashcards/cards/${card.id}/`, { method: "PATCH", body: JSON.stringify({ status: "review" }) }); setKnown((value) => value + 1); setKnownIds((value) => [...value, card.id]); }
      setIndex((value) => value + 1);
    } catch (caught) { setError(errorMessage(caught)); }
  }

  const done = index >= queue.length;
  return <div className="flash-modal-backdrop"><section className="study-session" aria-label="Режим изучения">
    <header><span>{done ? "Занятие завершено" : `${index + 1} из ${queue.length}`}</span><button onClick={onClose} aria-label="Закрыть">×</button></header>
    {done ? <div className="study-result"><span aria-hidden="true">✦</span><h2>Хорошая работа!</h2><p>Просмотрено: {queue.length}. Переведено в повторение: {known}.</p><div><button onClick={() => { onChanged(); onClose(); }}>Вернуться к карточкам</button>{queue.length - known > 0 && <button onClick={() => { setQueue(shuffled(queue.filter((entry) => !knownIds.includes(entry.id)))); setIndex(0); setKnown(0); setKnownIds([]); }}>Продолжить изучение</button>}</div></div> : <>
      <div className="study-card">
        {card.image_url && <Image src={card.image_url} alt="Иллюстрация карточки" width={440} height={240} unoptimized />}
        <h2>{card.term}</h2>{card.pronunciation && <p className="study-pronunciation">{card.pronunciation}</p>}<strong>{card.translation}</strong>{card.example && <blockquote>{card.example}</blockquote>}
      </div>
      {error && <p className="flash-error" role="alert">{error}</p>}
      <footer><button className="study-again" onClick={() => answer(false)}><b>×</b><span>Ещё изучаю</span></button><button className="study-known" onClick={() => answer(true)}><b>✓</b><span>Знаю</span></button></footer>
    </>}
  </section></div>;
}
