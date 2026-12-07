"use client";

import Link from "next/link";
import Image from "next/image";

import type { LeisureItem } from "@/lib/leisure";
import { mediaUrl } from "@/lib/leisure";

export function LeisureCard({ item, onFavorite, extra }: { item: LeisureItem; onFavorite: (item: LeisureItem) => void; extra?: React.ReactNode }) {
  return <article className="leisure-card">
    <Link href={`/leisure/${item.id}`} className="leisure-cover-link" aria-label={`Открыть ${item.title}`}>
      {item.cover_url ? <Image className="leisure-cover" src={mediaUrl(item.cover_url)} alt={`Обложка «${item.title}»`} fill sizes="(max-width: 480px) 50vw, (max-width: 820px) 33vw, 20vw" unoptimized /> : <span className="leisure-cover leisure-placeholder" aria-hidden="true"><b>✦</b><small>DayFlow</small></span>}
    </Link>
    <button className={`leisure-heart ${item.is_favorite ? "is-active" : ""}`} type="button" onClick={() => onFavorite(item)} aria-label={item.is_favorite ? "Убрать из избранного" : "Добавить в избранное"} aria-pressed={item.is_favorite}>♡</button>
    <div className="leisure-card-copy">
      <Link href={`/leisure/${item.id}`}><h2>{item.title}</h2></Link>
      {(item.format_label || item.country) && <p>{[item.format_label, item.country].filter(Boolean).join(" · ")}</p>}
      <div className="leisure-card-tags">{item.tags.slice(0, 3).map((tag) => <span key={tag}>{tag}</span>)}</div>
      {item.rating && <span className="leisure-rating" aria-label={`Оценка ${item.rating} из 10`}>★ {item.rating}/10</span>}
    </div>
    {extra}
    <span className={`leisure-status status-${item.status}`}>{item.status_label}</span>
  </article>;
}
