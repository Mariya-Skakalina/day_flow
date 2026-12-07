"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

import { Celebration, CelebrationKind, CelebrationState, celebrationMessage } from "@/components/Celebration";
import { CompletionMark } from "@/components/CompletionStyle";
import { EmptyState, PageHeader, SectionTag } from "@/components/DashboardPrimitives";
import { api, errorMessage } from "@/lib/api";

type Subtask = { id: number; title: string; is_completed: boolean; completed_at: string | null; created_at: string; updated_at: string };
type Goal = { id: number; title: string; is_archived: boolean; completed_at: string | null; completed_count: number; total_count: number; progress: number; subtasks: Subtask[]; created_at: string; updated_at: string };
type GoalResponse = { goal: Goal; celebration?: CelebrationKind | null; reactivated?: boolean };
type GoalMode = "active" | "archived";

export function GoalsWorkspace() {
  const [mode, setMode] = useState<GoalMode>("active");
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [editingKey, setEditingKey] = useState("");
  const [editValue, setEditValue] = useState("");
  const [leavingSubtasks, setLeavingSubtasks] = useState<Set<number>>(() => new Set());
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);
  const celebrationSequence = useRef(0);
  const celebrationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transitionTimers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => () => {
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    transitionTimers.current.forEach((timer) => clearTimeout(timer));
  }, []);

  useEffect(() => {
    let active = true;
    api<Goal[]>(`/api/goals/?status=${mode}`).then((nextGoals) => {
      if (!active) return;
      setGoals(nextGoals);
      setError("");
    }).catch((caught) => active && setError(errorMessage(caught))).finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [mode]);

  function selectMode(nextMode: GoalMode) {
    if (nextMode === mode) return;
    setLoading(true);
    setMode(nextMode);
  }

  function celebrate(kind: CelebrationKind) {
    const value = { id: ++celebrationSequence.current, kind, message: celebrationMessage(kind) };
    setCelebration(value);
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    celebrationTimer.current = setTimeout(() => setCelebration((current) => current?.id === value.id ? null : current), kind === "goal" ? 3200 : 1900);
  }

  function replaceGoal(goal: Goal) {
    const belongsHere = (mode === "archived") === goal.is_archived;
    setGoals((current) => belongsHere ? current.map((item) => item.id === goal.id ? goal : item) : current.filter((item) => item.id !== goal.id));
  }

  function afterTransition(callback: () => void, delay = 450) {
    const timer = setTimeout(() => {
      callback();
      transitionTimers.current.delete(timer);
    }, delay);
    transitionTimers.current.add(timer);
  }

  async function createGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get("title") ?? "").trim();
    if (!title) return;
    setBusy("goal-create"); setError("");
    try {
      const created = await api<Goal>("/api/goals/", { method: "POST", body: JSON.stringify({ title }) });
      if (mode !== "active") selectMode("active");
      else setGoals((current) => [created, ...current]);
      form.reset();
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function saveGoal(goal: Goal) {
    const title = editValue.trim();
    if (!title) return;
    setBusy(`goal-${goal.id}`); setError("");
    try {
      const updated = await api<Goal>(`/api/goals/${goal.id}/`, { method: "PATCH", body: JSON.stringify({ title }) });
      replaceGoal(updated); setEditingKey("");
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function deleteGoal(goal: Goal) {
    if (!window.confirm(`Удалить цель «${goal.title}» вместе с подзадачами и записями в плане?`)) return;
    setBusy(`goal-${goal.id}`); setError("");
    try {
      await api(`/api/goals/${goal.id}/`, { method: "DELETE" });
      setGoals((current) => current.filter((item) => item.id !== goal.id));
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function addSubtask(goal: Goal, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get("title") ?? "").trim();
    if (!title) return;
    setBusy(`subtask-create-${goal.id}`); setError("");
    try {
      const result = await api<GoalResponse>(`/api/goals/${goal.id}/subtasks/`, { method: "POST", body: JSON.stringify({ title }) });
      form.reset();
      if (result.reactivated) selectMode("active");
      else replaceGoal(result.goal);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function saveSubtask(goal: Goal, subtask: Subtask) {
    const title = editValue.trim();
    if (!title) return;
    setBusy(`subtask-${subtask.id}`); setError("");
    try {
      const updated = await api<Subtask>(`/api/goals/subtasks/${subtask.id}/`, { method: "PATCH", body: JSON.stringify({ title }) });
      replaceGoal({ ...goal, subtasks: goal.subtasks.map((item) => item.id === subtask.id ? updated : item) });
      setEditingKey("");
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function deleteSubtask(subtask: Subtask) {
    if (!window.confirm(`Удалить подзадачу «${subtask.title}» и все её записи в плане?`)) return;
    setBusy(`subtask-${subtask.id}`); setError("");
    try {
      await api(`/api/goals/subtasks/${subtask.id}/`, { method: "DELETE" });
      const refreshed = await api<Goal[]>(`/api/goals/?status=${mode}`);
      setGoals(refreshed);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function completeSubtask(subtask: Subtask) {
    setBusy(`subtask-${subtask.id}`); setError("");
    try {
      const result = await api<GoalResponse>(`/api/goals/subtasks/${subtask.id}/complete/`, { method: "POST", body: "{}" });
      if (result.celebration) celebrate(result.celebration);
      setLeavingSubtasks((current) => new Set(current).add(subtask.id));
      afterTransition(() => {
        setLeavingSubtasks((current) => { const next = new Set(current); next.delete(subtask.id); return next; });
        replaceGoal(result.goal);
      }, result.celebration === "goal" ? 650 : 450);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function completeEmptyGoal(goal: Goal) {
    setBusy(`goal-${goal.id}`); setError("");
    try {
      const result = await api<GoalResponse>(`/api/goals/${goal.id}/complete/`, { method: "POST", body: "{}" });
      if (result.celebration) celebrate(result.celebration);
      afterTransition(() => replaceGoal(result.goal), 650);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  return <>
    <PageHeader eyebrow="Направление" title="Цели" description="Большие намерения становятся реальнее, когда у каждого есть следующий шаг."/>
    {error && <div className="workspace-error" role="alert">{error}</div>}
    {celebration && <Celebration value={celebration}/>} 
    <div className="goals-toolbar">
      <div className="goal-tabs" role="tablist" aria-label="Состояние целей">
        <button type="button" role="tab" aria-selected={mode === "active"} onClick={() => selectMode("active")}>Активные</button>
        <button type="button" role="tab" aria-selected={mode === "archived"} onClick={() => selectMode("archived")}>Архив</button>
      </div>
      <form className="goal-create" onSubmit={createGoal}><label className="sr-only" htmlFor="new-goal">Новая цель</label><input id="new-goal" name="title" maxLength={200} placeholder="Сформулировать новую цель" required/><button type="submit" disabled={busy === "goal-create"}>+ Создать цель</button></form>
    </div>
    {loading ? <div className="goals-loading">Загружаем цели…</div> : goals.length === 0 ? <EmptyState title={mode === "active" ? "Активных целей пока нет" : "Архив пока пуст"} description={mode === "active" ? "Создайте цель — подзадачи можно добавить сейчас или позже." : "Здесь появятся цели после выполнения всех шагов."}/> : <div className="goal-grid">{goals.map((goal) => {
      const activeSubtasks = goal.subtasks.filter((item) => !item.is_completed);
      const completedSubtasks = goal.subtasks.filter((item) => item.is_completed);
      return <article className={`goal-card ${goal.is_archived ? "is-archived" : ""}`} key={goal.id}>
        <header className="goal-card-head">
          <div className="goal-title-block">{editingKey === `goal-${goal.id}` ? <form className="goal-inline-edit" onSubmit={(event) => { event.preventDefault(); saveGoal(goal); }}><label className="sr-only" htmlFor={`goal-title-${goal.id}`}>Название цели</label><input id={`goal-title-${goal.id}`} value={editValue} autoFocus maxLength={200} onChange={(event) => setEditValue(event.target.value)}/><button type="submit">Сохранить</button><button type="button" onClick={() => setEditingKey("")}>Отмена</button></form> : <><SectionTag>{goal.is_archived ? "Завершена" : "В работе"}</SectionTag><h2>{goal.title}</h2></>}</div>
          <div className="goal-actions"><button type="button" aria-label={`Редактировать цель «${goal.title}»`} onClick={() => { setEditingKey(`goal-${goal.id}`); setEditValue(goal.title); }}>✎</button><button type="button" aria-label={`Удалить цель «${goal.title}»`} onClick={() => deleteGoal(goal)}>×</button></div>
        </header>
        <div className="goal-progress"><div className="goal-progress-label"><strong>{goal.progress}%</strong><span>{goal.completed_count} из {goal.total_count} выполнено</span></div><div className="goal-progress-track" aria-label={`Прогресс ${goal.progress}%`}><span style={{ width: `${goal.progress}%` }}/></div></div>
        {activeSubtasks.length ? <div className="goal-subtasks">{activeSubtasks.map((subtask) => <div className={`goal-subtask-row ${leavingSubtasks.has(subtask.id) ? "is-leaving" : ""}`} key={subtask.id}><button type="button" className="completion-toggle" aria-label={`Выполнить подзадачу «${subtask.title}»`} aria-pressed="false" disabled={busy === `subtask-${subtask.id}` || leavingSubtasks.has(subtask.id)} onClick={() => completeSubtask(subtask)}><CompletionMark/></button>{editingKey === `subtask-${subtask.id}` ? <form className="item-edit" onSubmit={(event) => { event.preventDefault(); saveSubtask(goal, subtask); }}><label className="sr-only" htmlFor={`subtask-${subtask.id}`}>Название подзадачи</label><input id={`subtask-${subtask.id}`} value={editValue} autoFocus maxLength={200} onChange={(event) => setEditValue(event.target.value)}/><button type="submit">Сохранить</button><button type="button" onClick={() => setEditingKey("")}>Отмена</button></form> : <><span>{subtask.title}</span><div className="item-actions"><button type="button" aria-label={`Редактировать подзадачу «${subtask.title}»`} onClick={() => { setEditingKey(`subtask-${subtask.id}`); setEditValue(subtask.title); }}>✎</button><button type="button" aria-label={`Удалить подзадачу «${subtask.title}»`} onClick={() => deleteSubtask(subtask)}>×</button></div></>}</div>)}</div> : !goal.is_archived && goal.total_count > 0 ? <p className="goal-finished-note">Все шаги выполнены — переносим цель в архив…</p> : null}
        {completedSubtasks.length > 0 && <details className="completed-subtasks"><summary>Выполненные шаги · {completedSubtasks.length}</summary><div>{completedSubtasks.map((subtask) => <div className="completed-subtask" key={subtask.id}>{editingKey === `subtask-${subtask.id}` ? <form className="item-edit" onSubmit={(event) => { event.preventDefault(); saveSubtask(goal, subtask); }}><label className="sr-only" htmlFor={`completed-subtask-${subtask.id}`}>Название подзадачи</label><input id={`completed-subtask-${subtask.id}`} value={editValue} autoFocus maxLength={200} onChange={(event) => setEditValue(event.target.value)}/><button type="submit">Сохранить</button><button type="button" onClick={() => setEditingKey("")}>Отмена</button></form> : <><span>✓ {subtask.title}</span><div className="item-actions"><button type="button" aria-label={`Редактировать подзадачу «${subtask.title}»`} onClick={() => { setEditingKey(`subtask-${subtask.id}`); setEditValue(subtask.title); }}>✎</button><button type="button" aria-label={`Удалить подзадачу «${subtask.title}»`} onClick={() => deleteSubtask(subtask)}>×</button></div></>}</div>)}</div></details>}
        <form className="goal-subtask-create" onSubmit={(event) => addSubtask(goal, event)}><label className="sr-only" htmlFor={`new-subtask-${goal.id}`}>Новая подзадача</label><input id={`new-subtask-${goal.id}`} name="title" maxLength={200} placeholder={goal.is_archived ? "Добавить новый шаг и вернуть цель в работу" : "Добавить следующий шаг"} required/><button type="submit" disabled={busy === `subtask-create-${goal.id}`}>+ Добавить</button></form>
        {!goal.is_archived && goal.total_count === 0 && <button className="complete-empty-goal" type="button" disabled={busy === `goal-${goal.id}`} onClick={() => completeEmptyGoal(goal)}>Завершить цель</button>}
      </article>;
    })}</div>}
  </>;
}
