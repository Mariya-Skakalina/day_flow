"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

import { CompletionMark } from "@/components/CompletionStyle";
import { EmptyState, PageHeader, Panel } from "@/components/DashboardPrimitives";
import { api, errorMessage } from "@/lib/api";
import { formatQuantity, ShoppingItem, UNITS } from "@/lib/shopping";

type EditDraft = { name: string; quantity: string; unit: string; comment: string };

const emptyDraft = (): EditDraft => ({ name: "", quantity: "1", unit: UNITS[0], comment: "" });

export function ShoppingWorkspace() {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<EditDraft>(emptyDraft);
  const [createDraft, setCreateDraft] = useState<EditDraft>(emptyDraft);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    api<ShoppingItem[]>("/api/shopping/items/").then((nextItems) => {
      if (!active) return;
      setItems(nextItems);
      setError("");
    }).catch((caught) => active && setError(errorMessage(caught))).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  function replaceItem(item: ShoppingItem) {
    setItems((current) => current.map((entry) => entry.id === item.id ? item : entry));
  }

  async function createItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = createDraft.name.trim();
    if (!name) return;
    setBusy("create"); setError("");
    try {
      const created = await api<ShoppingItem>("/api/shopping/items/", { method: "POST", body: JSON.stringify({
        name,
        quantity: createDraft.quantity.trim() || "1",
        unit: createDraft.unit,
        comment: createDraft.comment.trim(),
      }) });
      setItems((current) => [...current, created]);
      setCreateDraft(emptyDraft());
      nameInput.current?.focus();
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function toggleItem(item: ShoppingItem) {
    setBusy(`item-${item.id}`); setError("");
    try {
      const updated = await api<ShoppingItem>(`/api/shopping/items/${item.id}/`, { method: "PATCH", body: JSON.stringify({ purchased: !item.purchased }) });
      replaceItem(updated);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function saveItem(item: ShoppingItem) {
    const name = draft.name.trim();
    if (!name) return;
    setBusy(`item-${item.id}`); setError("");
    try {
      const updated = await api<ShoppingItem>(`/api/shopping/items/${item.id}/`, { method: "PATCH", body: JSON.stringify({
        name, quantity: draft.quantity.trim() || "1", unit: draft.unit, comment: draft.comment.trim(),
      }) });
      replaceItem(updated);
      setEditingId(null);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function deleteItem(item: ShoppingItem) {
    if (!window.confirm(`Удалить «${item.name}» из списка покупок?`)) return;
    setBusy(`item-${item.id}`); setError("");
    try {
      await api(`/api/shopping/items/${item.id}/delete/`, { method: "DELETE" });
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function clearPurchased() {
    if (!window.confirm("Удалить все купленные товары из списка?")) return;
    setBusy("clear"); setError("");
    try {
      await api("/api/shopping/items/clear-purchased/", { method: "POST", body: "{}" });
      setItems((current) => current.filter((entry) => !entry.purchased));
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  function renderItem(item: ShoppingItem) {
    return <div className={`shopping-row ${item.purchased ? "is-purchased" : ""}`} key={item.id}>
      <button type="button" className="completion-toggle" aria-pressed={item.purchased} aria-label={item.purchased ? `Вернуть «${item.name}» в список покупок` : `Отметить «${item.name}» купленным`} disabled={busy === `item-${item.id}`} onClick={() => toggleItem(item)}><CompletionMark checked={item.purchased}/></button>
      {editingId === item.id ? <form className="shopping-edit" onSubmit={(event) => { event.preventDefault(); saveItem(item); }}>
        <label className="sr-only" htmlFor={`shopping-edit-name-${item.id}`}>Название товара</label>
        <input id={`shopping-edit-name-${item.id}`} className="shopping-edit-name" value={draft.name} autoFocus maxLength={220} onChange={(event) => setDraft({ ...draft, name: event.target.value })}/>
        <label className="sr-only" htmlFor={`shopping-edit-quantity-${item.id}`}>Количество</label>
        <input id={`shopping-edit-quantity-${item.id}`} type="number" min="0.001" step="0.001" inputMode="decimal" value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: event.target.value })}/>
        <label className="sr-only" htmlFor={`shopping-edit-unit-${item.id}`}>Единица измерения</label>
        <select id={`shopping-edit-unit-${item.id}`} value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value })}>{UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}</select>
        <button type="submit" disabled={busy === `item-${item.id}`}>Сохранить</button>
        <button type="button" onClick={() => setEditingId(null)}>Отмена</button>
        <label className="sr-only" htmlFor={`shopping-edit-comment-${item.id}`}>Комментарий</label>
        <input id={`shopping-edit-comment-${item.id}`} className="shopping-edit-comment" maxLength={500} placeholder="Комментарий (необязательно)" value={draft.comment} onChange={(event) => setDraft({ ...draft, comment: event.target.value })}/>
      </form> : <>
        <div className="shopping-item-body">
          <span className="shopping-item-name">{item.name}</span>
          <span className="shopping-item-qty">{formatQuantity(item.quantity)} {item.unit}</span>
          {item.comment && <span className="shopping-comment">{item.comment}</span>}
        </div>
        <div className="item-actions">
          <button type="button" aria-label={`Редактировать «${item.name}»`} onClick={() => { setEditingId(item.id); setDraft({ name: item.name, quantity: formatQuantity(item.quantity), unit: item.unit, comment: item.comment }); }}>✎</button>
          <button type="button" aria-label={`Удалить «${item.name}»`} onClick={() => deleteItem(item)}>×</button>
        </div>
      </>}
    </div>;
  }

  const toBuy = items.filter((item) => !item.purchased);
  const purchased = items.filter((item) => item.purchased);

  return <>
    <PageHeader eyebrow="Дом и быт" title="Покупки" description="Список покупок под рукой: отмечайте купленное и добавляйте новое на ходу."/>
    {error && <div className="workspace-error" role="alert">{error}</div>}
    <form className="shopping-create" onSubmit={createItem}>
      <label className="sr-only" htmlFor="shopping-name">Новый товар</label>
      <input ref={nameInput} id="shopping-name" name="name" maxLength={220} placeholder="Что купить?" required value={createDraft.name} onChange={(event) => setCreateDraft({ ...createDraft, name: event.target.value })}/>
      <label className="sr-only" htmlFor="shopping-quantity">Количество</label>
      <input id="shopping-quantity" name="quantity" type="number" min="0.001" step="0.001" inputMode="decimal" value={createDraft.quantity} onChange={(event) => setCreateDraft({ ...createDraft, quantity: event.target.value })}/>
      <label className="sr-only" htmlFor="shopping-unit">Единица измерения</label>
      <select id="shopping-unit" name="unit" value={createDraft.unit} onChange={(event) => setCreateDraft({ ...createDraft, unit: event.target.value })}>{UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}</select>
      <label className="sr-only" htmlFor="shopping-comment">Комментарий</label>
      <input id="shopping-comment" name="comment" maxLength={500} placeholder="Комментарий (необязательно)" value={createDraft.comment} onChange={(event) => setCreateDraft({ ...createDraft, comment: event.target.value })}/>
      <button type="submit" disabled={busy === "create"}>+ Добавить</button>
    </form>
    {loading ? <div className="goals-loading">Загружаем список…</div> : items.length === 0 ? <EmptyState title="Список покупок пуст" description="Добавьте первый товар — например, молоко или хлеб."/> : <div className="shopping-groups">
      <Panel title={`Нужно купить · ${toBuy.length}`} tone="paper">
        {toBuy.length === 0 ? <EmptyState compact title="Всё куплено" description="Добавьте новые товары или верните купленные обратно в список."/> : <div className="shopping-list">{toBuy.map(renderItem)}</div>}
      </Panel>
      {purchased.length > 0 && <Panel title={`Куплено · ${purchased.length}`} tone="olive">
        <div className="shopping-done-toolbar"><button type="button" className="shopping-clear" disabled={busy === "clear"} onClick={clearPurchased}>Удалить купленные</button></div>
        <div className="shopping-list">{purchased.map(renderItem)}</div>
      </Panel>}
    </div>}
  </>;
}
