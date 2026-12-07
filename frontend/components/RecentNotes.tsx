"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";

import { Panel } from "@/components/DashboardPrimitives";
import { Note } from "@/components/NotesWorkspace";
import { api, errorMessage } from "@/lib/api";

export function RecentNotes() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api<Note[]>("/api/notes/?state=active&sort=updated_desc&limit=4").then((items) => {
      if (active) setNotes(Array.isArray(items) ? items : []);
    }).catch((caught) => { if (active) setError(errorMessage(caught)); });
    return () => { active = false; };
  }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get("title") ?? "").trim();
    if (!title) return;
    setBusy(true); setError("");
    try {
      const note = await api<Note>("/api/notes/", { method: "POST", body: JSON.stringify({ title, content: "", color: "paper", tags: [] }) });
      // This component may render outside an App Router test context; a full
      // navigation also guarantees the freshly created note is fetched.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/notes?open=${note.id}`);
    } catch (caught) { setError(errorMessage(caught)); setBusy(false); }
  }

  return <Panel title="Заметки" description="Закреплённые и недавно изменённые" tone="lilac" className="recent-notes-panel">
    <form className="inline-create compact" onSubmit={create}><label className="sr-only" htmlFor="quick-note">Быстрая заметка</label><input id="quick-note" name="title" maxLength={200} placeholder="Быстро записать мысль" required/><button type="submit" disabled={busy}>+<span>Создать</span></button></form>
    {error && <p className="recent-notes-error" role="alert">{error}</p>}
    {notes.length > 0 ? <div className="recent-notes-list">{notes.map((note) => <Link key={note.id} href={`/notes?open=${note.id}`}><span>{note.is_pinned ? "◆" : "◇"}</span><strong>{note.title || "Без названия"}</strong><small>{note.excerpt || "Пустая заметка"}</small></Link>)}</div> : <p className="recent-notes-empty">Заметок пока нет. Быструю запись можно создать прямо здесь.</p>}
    <Link className="recent-notes-all" href="/notes">Все заметки →</Link>
  </Panel>;
}
