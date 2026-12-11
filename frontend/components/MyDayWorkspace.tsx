"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { CalendarDayButton } from "@/components/CalendarDayButton";
import { CompletionMark } from "@/components/CompletionStyle";
import { Celebration, CelebrationKind, CelebrationState, celebrationMessage } from "@/components/Celebration";
import { EmptyState, PageHeader, Panel, SectionTag } from "@/components/DashboardPrimitives";
import { RecentNotes } from "@/components/RecentNotes";
import { api, errorMessage } from "@/lib/api";
import { CalendarProgress, dateKey, monthCells, monthKey, sameDate } from "@/lib/calendar";

type Task = { id: number; title: string; date: string; is_completed: boolean; goal_subtask_id: number | null; goal_id: number | null; goal_title: string | null; goal_subtask_title: string | null; recurrence_id: number | null; repeat_type: string | null; created_at: string; updated_at: string };
type Habit = { id: number; title: string; completed: boolean; created_at: string; updated_at: string };
type AvailableSubtask = { id: number; title: string; goal_id: number; goal_title: string; path?: string[] };
type BulkPlanResult = { tasks: Task[]; added_count: number; skipped_ids: number[] };
type TaskUpdate = Task & { celebration?: CelebrationKind | null; affected_dates?: string[] };

const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export function MyDayWorkspace() {
  const initialDate = useMemo(() => new Date(), []);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [visibleMonth, setVisibleMonth] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
  const [tasks, setTasks] = useState<Task[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [availableSubtasks, setAvailableSubtasks] = useState<AvailableSubtask[]>([]);
  const [calendarProgress, setCalendarProgress] = useState<Record<string, CalendarProgress>>({});
  const [calendarRevision, setCalendarRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [editingTask, setEditingTask] = useState<number | null>(null);
  const [editingHabit, setEditingHabit] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");
  const [exitingTasks, setExitingTasks] = useState<Set<number>>(() => new Set());
  const [selectedSubtasks, setSelectedSubtasks] = useState<Set<number>>(() => new Set());
  const [pickerFilter, setPickerFilter] = useState("");
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);
  const celebrationSequence = useRef(0);
  const celebrationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const selectedKey = dateKey(selectedDate);

  useEffect(() => () => {
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    exitTimers.current.forEach((timer) => clearTimeout(timer));
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api<Task[]>(`/api/planner/tasks/?date=${selectedKey}`),
      api<Habit[]>(`/api/habits/?date=${selectedKey}`),
      api<AvailableSubtask[]>(`/api/goals/subtasks/available/?date=${selectedKey}`)
    ]).then(([nextTasks, nextHabits, nextSubtasks]) => {
      if (!active) return;
      setTasks(nextTasks.filter((task) => !task.is_completed));
      setHabits(nextHabits);
      setAvailableSubtasks(nextSubtasks);
      setError("");
      setLoading(false);
    }).catch((caught) => {
      if (!active) return;
      setError(errorMessage(caught));
      setLoading(false);
    });
    return () => { active = false; };
  }, [selectedKey]);

  useEffect(() => {
    let active = true;
    api<CalendarProgress[]>(`/api/planner/calendar/?month=${monthKey(visibleMonth)}`).then((items) => {
      if (!active) return;
      setCalendarProgress(Object.fromEntries(items.map((item) => [item.date, item])));
    }).catch((caught) => active && setError(errorMessage(caught)));
    return () => { active = false; };
  }, [visibleMonth, calendarRevision]);

  function celebrate(kind: CelebrationKind) {
    const value = { id: ++celebrationSequence.current, kind, message: celebrationMessage(kind) };
    setCelebration(value);
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    celebrationTimer.current = setTimeout(() => {
      setCelebration((current) => current?.id === value.id ? null : current);
    }, kind === "goal" ? 3200 : 1900);
  }

  function selectDate(date: Date) {
    if (sameDate(date, selectedDate)) return;
    setLoading(true);
    setEditingTask(null);
    setEditingHabit(null);
    setSelectedSubtasks(new Set());
    setSelectedDate(date);
  }

  function moveMonth(offset: number) {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get("title") ?? "").trim();
    if (!title) return;
    setBusy("task-create"); setError("");
    try {
      const created = await api<Task>("/api/planner/tasks/", { method: "POST", body: JSON.stringify({ title, date: selectedKey }) });
      setTasks((current) => [...current, created]);
      setCalendarRevision((current) => current + 1);
      form.reset();
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function saveTask(task: Task) {
    const title = editValue.trim();
    if (!title) return;
    setBusy(`task-${task.id}`); setError("");
    try {
      const updated = await api<Task>(`/api/planner/tasks/${task.id}/`, { method: "PATCH", body: JSON.stringify({ title }) });
      setTasks((current) => current.map((item) => item.id === task.id ? updated : item));
      setEditingTask(null);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function toggleTask(task: Task) {
    setBusy(`task-${task.id}`); setError("");
    try {
      const updated = await api<TaskUpdate>(`/api/planner/tasks/${task.id}/`, { method: "PATCH", body: JSON.stringify({ is_completed: !task.is_completed }) });
      setTasks((current) => current.map((item) => item.id === task.id ? updated : item));
      if (updated.is_completed) {
        if (updated.celebration) celebrate(updated.celebration);

        setExitingTasks((current) => new Set(current).add(task.id));
        const exitTimer = setTimeout(() => {
          setTasks((current) => current.filter((item) => item.id !== task.id));
          setExitingTasks((current) => {
            const next = new Set(current);
            next.delete(task.id);
            return next;
          });
          exitTimers.current.delete(task.id);
        }, updated.celebration === "goal" ? 650 : 480);
        exitTimers.current.set(task.id, exitTimer);
        setCalendarRevision((current) => current + 1);
      }
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function deleteTask(task: Task) {
    if (!window.confirm(`Удалить задачу «${task.title}»?`)) return;
    setBusy(`task-${task.id}`); setError("");
    try {
      await api(`/api/planner/tasks/${task.id}/`, { method: "DELETE" });
      setTasks((current) => current.filter((item) => item.id !== task.id));
      setCalendarRevision((current) => current + 1);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function planSubtask(subtask: AvailableSubtask) {
    setBusy(`plan-${subtask.id}`); setError("");
    try {
      const created = await api<Task>("/api/planner/goal-tasks/", { method: "POST", body: JSON.stringify({ subtask_id: subtask.id, date: selectedKey }) });
      setTasks((current) => [...current, created]);
      setAvailableSubtasks((current) => current.filter((item) => item.id !== subtask.id));
      setCalendarRevision((current) => current + 1);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  function toggleSelected(id: number) {
    setSelectedSubtasks((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function planSelected() {
    const ids = [...selectedSubtasks];
    if (!ids.length) return;
    setBusy("plan-bulk"); setError("");
    try {
      const result = await api<BulkPlanResult>("/api/planner/goal-tasks/bulk/", { method: "POST", body: JSON.stringify({ subtask_ids: ids, date: selectedKey }) });
      setTasks((current) => [...current, ...result.tasks]);
      const removed = new Set(ids);
      setAvailableSubtasks((current) => current.filter((item) => !removed.has(item.id)));
      setSelectedSubtasks(new Set());
      setCalendarRevision((current) => current + 1);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function createHabit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get("title") ?? "").trim();
    if (!title) return;
    setBusy("habit-create"); setError("");
    try {
      const created = await api<Habit>(`/api/habits/?date=${selectedKey}`, { method: "POST", body: JSON.stringify({ title }) });
      setHabits((current) => [...current, created]);
      form.reset();
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function saveHabit(habit: Habit) {
    const title = editValue.trim();
    if (!title) return;
    setBusy(`habit-${habit.id}`); setError("");
    try {
      await api(`/api/habits/${habit.id}/`, { method: "PATCH", body: JSON.stringify({ title }) });
      setHabits((current) => current.map((item) => item.id === habit.id ? { ...item, title } : item));
      setEditingHabit(null);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function toggleHabit(habit: Habit) {
    setBusy(`habit-${habit.id}`); setError("");
    try {
      await api(`/api/habits/${habit.id}/completion/`, habit.completed
        ? { method: "DELETE", body: JSON.stringify({ date: selectedKey }) }
        : { method: "POST", body: JSON.stringify({ date: selectedKey }) });
      setHabits((current) => current.map((item) => item.id === habit.id ? { ...item, completed: !item.completed } : item));
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  async function deleteHabit(habit: Habit) {
    if (!window.confirm(`Удалить привычку «${habit.title}» и все её отметки?`)) return;
    setBusy(`habit-${habit.id}`); setError("");
    try {
      await api(`/api/habits/${habit.id}/`, { method: "DELETE" });
      setHabits((current) => current.filter((item) => item.id !== habit.id));
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(""); }
  }

  const dateLabel = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" }).format(selectedDate);
  const monthLabel = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(visibleMonth);
  const cells = monthCells(visibleMonth);

  return <>
    <PageHeader eyebrow="Личный ритм" title="Мой день" description="Задачи и привычки выбранной даты — в одном спокойном пространстве." aside={<div className="current-date"><span>Выбрано</span><strong>{selectedDate.getDate()}</strong><small>{new Intl.DateTimeFormat("ru-RU", { month: "long" }).format(selectedDate)}</small></div>}/>
    {error && <div className="workspace-error" role="alert">{error}</div>}
    {celebration && <Celebration value={celebration}/>} 
    <div className="my-day-grid">
      <Panel title="Задачи дня" description={dateLabel} className="tasks-panel">
        <div className="panel-toolbar"><SectionTag>{loading ? "Загружаем" : `${tasks.length} ${tasks.length === 1 ? "задача" : "задач"}`}</SectionTag><span>Только выбранная дата</span></div>
        <form className="inline-create" onSubmit={createTask}><label className="sr-only" htmlFor="new-task">Новая задача</label><input id="new-task" name="title" maxLength={200} placeholder="Добавить задачу на этот день" required/><button type="submit" disabled={busy === "task-create"}>{busy === "task-create" ? "…" : "+"}<span>Добавить</span></button></form>
        <details className="goal-day-picker"><summary>Выбрать из целей <span>{availableSubtasks.length}</span></summary>{availableSubtasks.length === 0 ? <p>Все доступные шаги уже запланированы на этот день или активных подзадач пока нет.</p> : (() => {
          const query = pickerFilter.trim().toLowerCase();
          const filtered = query ? availableSubtasks.filter((subtask) => `${subtask.goal_title} ${subtask.title} ${(subtask.path ?? []).join(" ")}`.toLowerCase().includes(query)) : availableSubtasks;
          return <div>
            <label className="sr-only" htmlFor="goal-day-filter">Фильтр заданий из целей</label>
            <input id="goal-day-filter" className="goal-day-filter" value={pickerFilter} placeholder="Фильтр по цели, группе или заданию" onChange={(event) => setPickerFilter(event.target.value)}/>
            {filtered.length === 0 ? <p>Ничего не найдено — измените фильтр.</p> : filtered.map((subtask) => <div className="goal-day-option" key={subtask.id}><input type="checkbox" checked={selectedSubtasks.has(subtask.id)} aria-label={`Выбрать «${subtask.title}»`} onChange={() => toggleSelected(subtask.id)}/><span><small>{subtask.goal_title}{subtask.path?.length ? ` › ${subtask.path.join(" › ")}` : ""}</small><strong>{subtask.title}</strong></span><button type="button" disabled={busy === `plan-${subtask.id}`} onClick={() => planSubtask(subtask)}>Добавить</button></div>)}
            {selectedSubtasks.size > 0 && <button type="button" className="goal-day-bulk" disabled={busy === "plan-bulk"} onClick={planSelected}>{busy === "plan-bulk" ? "Добавляем…" : `Добавить выбранные (${selectedSubtasks.size})`}</button>}
          </div>;
        })()}</details>
        {loading ? <div className="list-loading">Загружаем задачи…</div> : tasks.length === 0 ? <EmptyState title="День пока свободен" description="Добавьте обычную задачу или выберите следующий шаг из активной цели."/> : <div className="day-items">{tasks.map((task) => <div className={`day-item ${task.is_completed ? "is-completed" : ""} ${exitingTasks.has(task.id) ? "is-leaving" : ""}`} key={task.id}><button className="completion-toggle" type="button" aria-label={task.is_completed ? `Снять отметку с задачи «${task.title}»` : `Отметить задачу «${task.title}»`} aria-pressed={task.is_completed} disabled={busy === `task-${task.id}` || exitingTasks.has(task.id)} onClick={() => toggleTask(task)}><CompletionMark checked={task.is_completed}/></button>{editingTask === task.id ? <form className="item-edit" onSubmit={(event) => { event.preventDefault(); saveTask(task); }}><label className="sr-only" htmlFor={`task-${task.id}`}>Название задачи</label><input id={`task-${task.id}`} value={editValue} maxLength={200} autoFocus onChange={(event) => setEditValue(event.target.value)}/><button type="submit">Сохранить</button><button type="button" onClick={() => setEditingTask(null)}>Отмена</button></form> : <><span className="item-copy"><span className="item-title">{task.title}</span>{task.goal_subtask_id && <small className="goal-source">Цель · {task.goal_title}</small>}{task.recurrence_id && <small className="recurrence-source">Повторяется · управление в календаре</small>}</span><div className="item-actions">{!task.goal_subtask_id && !task.recurrence_id && <button type="button" onClick={() => { setEditingTask(task.id); setEditingHabit(null); setEditValue(task.title); }} aria-label={`Редактировать задачу «${task.title}»`}>✎</button>}{!task.recurrence_id && <button type="button" onClick={() => deleteTask(task)} aria-label={task.goal_subtask_id ? `Убрать подзадачу «${task.title}» из плана дня` : `Удалить задачу «${task.title}»`}>×</button>}</div></>}</div>)}</div>}
      </Panel>
      <div className="my-day-side">
        <section className="mini-calendar" aria-label="Выбор даты"><div className="calendar-head"><button type="button" onClick={() => moveMonth(-1)} aria-label="Предыдущий месяц">‹</button><strong>{monthLabel}</strong><button type="button" onClick={() => moveMonth(1)} aria-label="Следующий месяц">›</button></div><div className="mini-weekdays" aria-hidden="true">{weekdays.map((day) => <span key={day}>{day}</span>)}</div><div className="mini-days">{cells.map((date, index) => {
          if (!date) return <span key={`blank-${index}`}/>;
          const key = dateKey(date);
          const progress = calendarProgress[key];
          return <CalendarDayButton key={key} date={date} selectedDate={selectedDate} today={initialDate} progress={progress} onSelect={selectDate}/>;
        })}</div></section>
        <Panel title="Привычки" description={`Отметки за ${dateLabel}`} tone="olive" className="habits-panel">
          <form className="inline-create compact" onSubmit={createHabit}><label className="sr-only" htmlFor="new-habit">Новая привычка</label><input id="new-habit" name="title" maxLength={120} placeholder="Добавить привычку" required/><button type="submit" disabled={busy === "habit-create"}>{busy === "habit-create" ? "…" : "+"}<span>Добавить</span></button></form>
          {loading ? <div className="list-loading compact">Загружаем привычки…</div> : habits.length === 0 ? <EmptyState compact title="Привычек пока нет" description="Добавьте привычку и отмечайте её выполнение за выбранную дату."/> : <div className="day-items habit-items">{habits.map((habit) => <div className={`day-item ${habit.completed ? "is-completed" : ""}`} key={habit.id}><button className="completion-toggle" type="button" aria-label={habit.completed ? `Снять отметку с привычки «${habit.title}»` : `Отметить привычку «${habit.title}»`} aria-pressed={habit.completed} disabled={busy === `habit-${habit.id}`} onClick={() => toggleHabit(habit)}><CompletionMark checked={habit.completed}/></button>{editingHabit === habit.id ? <form className="item-edit" onSubmit={(event) => { event.preventDefault(); saveHabit(habit); }}><label className="sr-only" htmlFor={`habit-${habit.id}`}>Название привычки</label><input id={`habit-${habit.id}`} value={editValue} maxLength={120} autoFocus onChange={(event) => setEditValue(event.target.value)}/><button type="submit">Сохранить</button><button type="button" onClick={() => setEditingHabit(null)}>Отмена</button></form> : <><span className="item-title">{habit.title}</span><div className="item-actions"><button type="button" onClick={() => { setEditingHabit(habit.id); setEditingTask(null); setEditValue(habit.title); }} aria-label={`Редактировать привычку «${habit.title}»`}>✎</button><button type="button" onClick={() => deleteHabit(habit)} aria-label={`Удалить привычку «${habit.title}»`}>×</button></div></>}</div>)}</div>}
        </Panel>
      </div>
    </div>
    <RecentNotes/>
  </>;
}
