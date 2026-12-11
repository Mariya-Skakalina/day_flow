"use client";

import { useMemo, useState } from "react";

import type { Goal } from "@/components/GoalsWorkspace";
import { api, errorMessage } from "@/lib/api";
import { BulkItem, parseBulkText, toItemsPayload } from "@/lib/goalTree";

function PreviewItems({ items }: { items: BulkItem[] }) {
  return <ul className="bulk-preview-list">{items.map((item, index) => <li key={`${item.title}-${index}`}>
    <span className={item.children?.length ? "is-group" : ""}>{item.title}</span>
    {item.children?.length ? <PreviewItems items={item.children}/> : null}
  </li>)}</ul>;
}

export function BulkSubtaskModal({ goalId, parentId, parentTitle, onClose, onCreated }: {
  goalId: number;
  parentId: number | null;
  parentTitle: string | null;
  onClose: () => void;
  onCreated: (result: { goal: Goal; reactivated: boolean }) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const parsed = useMemo(() => parseBulkText(text), [text]);

  async function submit() {
    if (!parsed.count || parsed.errors.length) return;
    setBusy(true); setError("");
    try {
      const result = await api<{ goal: Goal; reactivated: boolean; created_count: number }>(`/api/goals/${goalId}/bulk-subtasks/`, {
        method: "POST",
        body: JSON.stringify({ parent_id: parentId, items: toItemsPayload(parsed.items) }),
      });
      onCreated(result);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }

  return <div className="scope-backdrop" role="presentation" onClick={onClose}>
    <div className="scope-dialog bulk-dialog" role="dialog" aria-modal="true" aria-labelledby="bulk-title" onClick={(event) => event.stopPropagation()}>
      <span>Массовое добавление</span>
      <h2 id="bulk-title">{parentTitle ? `В группу «${parentTitle}»` : "В корень цели"}</h2>
      <p>Каждый элемент — с новой строки. Отступ (таб или 2 пробела) создаёт вложенную группу. Список можно править перед сохранением.</p>
      <label className="sr-only" htmlFor="bulk-text">Список элементов</label>
      <textarea id="bulk-text" value={text} rows={8} placeholder={"Модуль 1\n  Урок 9\n    Задание 1\n    Задание 2"} onChange={(event) => setText(event.target.value)}/>
      {parsed.errors.length > 0 && <div className="error-box" role="alert">{parsed.errors.join(" ")}</div>}
      {parsed.count > 0 && <div className="bulk-preview">
        <PreviewItems items={parsed.items}/>
        <small>Элементов: {parsed.count}</small>
      </div>}
      {error && <div className="workspace-error" role="alert">{error}</div>}
      <div className="bulk-actions">
        <button type="button" disabled={busy || !parsed.count || parsed.errors.length > 0} onClick={submit}>{busy ? "Добавляем…" : parsed.count ? `Добавить (${parsed.count})` : "Добавить"}</button>
        <button type="button" onClick={onClose}>Отмена</button>
      </div>
    </div>
  </div>;
}
