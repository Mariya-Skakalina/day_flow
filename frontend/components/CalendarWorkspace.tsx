"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { CalendarDayButton } from "@/components/CalendarDayButton";
import { Celebration, CelebrationKind, CelebrationState, celebrationMessage } from "@/components/Celebration";
import { CompletionMark } from "@/components/CompletionStyle";
import { EmptyState, PageHeader, Panel, SectionTag } from "@/components/DashboardPrimitives";
import { api, errorMessage } from "@/lib/api";
import { CalendarProgress, dateKey, monthCells, monthKey } from "@/lib/calendar";

type RepeatType = "none" | "daily" | "weekdays" | "weekly" | "monthly" | "interval_days" | "interval_weeks" | "interval_months";
type Task = {
  id: number; title: string; date: string; is_completed: boolean;
  goal_subtask_id: number | null; goal_title: string | null;
  recurrence_id: number | null; repeat_type: RepeatType | null; repeat_interval: number | null;
  repeat_weekdays: number[] | null; repeat_start_date: string | null; repeat_end_date: string | null;
};
type TaskUpdate = Task & { celebration?: CelebrationKind | null; affected_dates?: string[] };
type Editor = { task: Task | null; title: string; repeatType: RepeatType; interval: number; weekdays: number[]; endDate: string };
type PendingAction = { kind: "save" | "delete"; task: Task; editor?: Editor };

const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const repeatOptions: { value: RepeatType; label: string }[] = [
  { value: "none", label: "Без повторения" },
  { value: "daily", label: "Каждый день" },
  { value: "weekdays", label: "По выбранным дням недели" },
  { value: "weekly", label: "Каждую неделю" },
  { value: "monthly", label: "Каждый месяц" },
  { value: "interval_days", label: "Каждые N дней" },
  { value: "interval_weeks", label: "Каждые N недель" },
  { value: "interval_months", label: "Каждые N месяцев" },
];

function blankEditor(selectedDate: Date): Editor {
  return { task: null, title: "", repeatType: "none", interval: 2, weekdays: [selectedDate.getDay() === 0 ? 6 : selectedDate.getDay() - 1], endDate: "" };
}

function editorFor(task: Task): Editor {
  return {
    task,
    title: task.title,
    repeatType: task.repeat_type ?? "none",
    interval: task.repeat_interval ?? 2,
    weekdays: task.repeat_weekdays ?? [],
    endDate: task.repeat_end_date ?? "",
  };
}

export function CalendarWorkspace() {
  const today = useMemo(() => new Date(), []);
  const [selectedDate, setSelectedDate] = useState(today);
  const [visibleMonth, setVisibleMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [tasks, setTasks] = useState<Task[]>([]);
  const [progress, setProgress] = useState<Record<string, CalendarProgress>>({});
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState<Editor>(() => blankEditor(today));
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);
  const celebrationSequence = useRef(0);
  const celebrationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedKey = dateKey(selectedDate);

  useEffect(() => () => { if (celebrationTimer.current) clearTimeout(celebrationTimer.current); }, []);

  useEffect(() => {
    let active = true;
    api<Task[]>(`/api/planner/tasks/?date=${selectedKey}`).then((items) => {
      if (!active) return;
      setTasks(items);
      setLoading(false);
      setError("");
    }).catch((caught) => { if (active) { setError(errorMessage(caught)); setLoading(false); } });
    return () => { active = false; };
  }, [selectedKey, revision]);

  useEffect(() => {
    let active = true;
    api<CalendarProgress[]>(`/api/planner/calendar/?month=${monthKey(visibleMonth)}`).then((items) => {
      if (active) setProgress(Object.fromEntries(items.map((item) => [item.date, item])));
    }).catch((caught) => { if (active) setError(errorMessage(caught)); });
    return () => { active = false; };
  }, [visibleMonth, revision]);

  function celebrate(kind: CelebrationKind) {
    const value = { id: ++celebrationSequence.current, kind, message: celebrationMessage(kind) };
    setCelebration(value);
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    celebrationTimer.current = setTimeout(() => setCelebration((current) => current?.id === value.id ? null : current), kind === "goal" ? 3200 : 1900);
  }

  function selectDate(value: Date) {
    setLoading(true);
    setSelectedDate(value);
    setEditor(blankEditor(value));
    if (value.getMonth() !== visibleMonth.getMonth() || value.getFullYear() !== visibleMonth.getFullYear()) {
      setVisibleMonth(new Date(value.getFullYear(), value.getMonth(), 1));
    }
  }

  function moveMonth(offset: number) {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  }

  function moveYear(offset: number) {
    setVisibleMonth((current) => new Date(current.getFullYear() + offset, current.getMonth(), 1));
  }

  function payload(value: Editor) {
    return {
      title: value.title.trim(),
      repeat_type: value.repeatType,
      repeat_interval: value.interval,
      repeat_weekdays: value.weekdays,
      repeat_end_date: value.endDate || null,
    };
  }

  async function createTask(value: Editor) {
    const created = await api<Task>("/api/planner/tasks/", {
      method: "POST",
      body: JSON.stringify({ ...payload(value), date: selectedKey }),
    });
    setTasks((current) => [...current, created]);
  }

  async function updateTask(task: Task, value: Editor, scope: "single" | "future") {
    const body = scope === "single" ? { title: value.title.trim(), scope } : { ...payload(value), scope };
    const updated = await api<Task>(`/api/planner/tasks/${task.id}/`, { method: "PATCH", body: JSON.stringify(body) });
    setTasks((current) => current.map((item) => item.id === task.id ? updated : item));
  }

  async function submitEditor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor.title.trim()) return;
    if (editor.task?.recurrence_id) {
      setPending({ kind: "save", task: editor.task, editor });
      return;
    }
    setBusy(true); setError("");
    try {
      if (editor.task) await updateTask(editor.task, editor, "future");
      else await createTask(editor);
      setEditor(blankEditor(selectedDate));
      setRevision((value) => value + 1);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }

  async function toggleTask(task: Task) {
    setBusy(true); setError("");
    try {
      const updated = await api<TaskUpdate>(`/api/planner/tasks/${task.id}/`, { method: "PATCH", body: JSON.stringify({ is_completed: !task.is_completed }) });
      setTasks((current) => current.map((item) => item.id === task.id ? updated : item));
      if (updated.celebration) celebrate(updated.celebration);
      setRevision((value) => value + 1);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }

  async function deleteTask(task: Task, scope?: "single" | "future") {
    if (task.recurrence_id && !scope) { setPending({ kind: "delete", task }); return; }
    if (!task.recurrence_id && !window.confirm(`Удалить задачу «${task.title}»?`)) return;
    setBusy(true); setError("");
    try {
      await api(`/api/planner/tasks/${task.id}/${scope ? `?scope=${scope}` : ""}`, { method: "DELETE" });
      setTasks((current) => current.filter((item) => item.id !== task.id));
      if (editor.task?.id === task.id) setEditor(blankEditor(selectedDate));
      setRevision((value) => value + 1);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); setPending(null); }
  }

  async function resolveScope(scope: "single" | "future") {
    if (!pending) return;
    if (pending.kind === "delete") { await deleteTask(pending.task, scope); return; }
    if (!pending.editor) return;
    setBusy(true); setError("");
    try {
      await updateTask(pending.task, pending.editor, scope);
      setEditor(blankEditor(selectedDate));
      setRevision((value) => value + 1);
      setPending(null);
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setBusy(false); }
  }

  const cells = monthCells(visibleMonth);
  const monthLabel = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(visibleMonth);
  const dateLabel = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(selectedDate);
  const intervalLabel = editor.repeatType === "interval_days" ? "дней" : editor.repeatType === "interval_weeks" ? "недель" : "месяцев";

  return <>
    <PageHeader eyebrow="Планирование" title="Календарь" description="Все обычные задачи и шаги целей по датам — с историей выполнения и спокойной индикацией прогресса." />
    {error && <div className="workspace-error" role="alert">{error}</div>}
    {celebration && <Celebration value={celebration}/>} 
    <div className="calendar-layout">
      <Panel title="Месячный обзор" description="Привычки не участвуют в прогрессе дня." className="full-calendar-panel">
        <div className="full-calendar-toolbar">
          <div><button type="button" onClick={() => moveYear(-1)} aria-label="Предыдущий год">«</button><button type="button" onClick={() => moveMonth(-1)} aria-label="Предыдущий месяц">‹</button></div>
          <strong>{monthLabel}</strong>
          <div><button type="button" onClick={() => selectDate(today)}>Сегодня</button><button type="button" onClick={() => moveMonth(1)} aria-label="Следующий месяц">›</button><button type="button" onClick={() => moveYear(1)} aria-label="Следующий год">»</button></div>
        </div>
        <div className="full-calendar-weekdays" aria-hidden="true">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
        <div className="full-calendar-grid">{cells.map((value, index) => value
          ? <CalendarDayButton key={dateKey(value)} date={value} selectedDate={selectedDate} today={today} progress={progress[dateKey(value)]} variant="full" onSelect={selectDate}/>
          : <span className="calendar-blank" key={`blank-${index}`}/>)}</div>
        <div className="calendar-legend" aria-label="Шкала прогресса"><span>Нет задач</span><i className="progress-zero"/><i className="progress-25"/><i className="progress-50"/><i className="progress-75"/><i className="progress-99"/><i className="progress-100"/><span>100%</span></div>
      </Panel>

      <div className="calendar-day-column">
        <Panel title="Задачи дня" description={dateLabel} tone="peach">
          <div className="panel-toolbar"><SectionTag>{loading ? "Загружаем" : `${tasks.filter((task) => task.is_completed).length} из ${tasks.length} выполнено`}</SectionTag><span>История сохраняется</span></div>
          {loading ? <div className="list-loading compact">Загружаем задачи…</div> : tasks.length === 0 ? <EmptyState compact title="День пока свободен" description="Создайте разовую или повторяющуюся задачу ниже."/> : <div className="day-items calendar-task-list">{tasks.map((task) => <div className={`day-item ${task.is_completed ? "is-completed" : ""}`} key={task.id}>
            <button className="completion-toggle" type="button" aria-label={task.is_completed ? `Снять отметку с задачи «${task.title}»` : `Выполнить задачу «${task.title}»`} aria-pressed={task.is_completed} disabled={busy} onClick={() => toggleTask(task)}><CompletionMark checked={task.is_completed}/></button>
            <span className="item-copy"><span className="item-title">{task.title}</span><small className={task.goal_subtask_id ? "goal-source" : "recurrence-source"}>{task.goal_subtask_id ? `Цель · ${task.goal_title}` : task.recurrence_id ? "Повторяющаяся задача" : "Обычная задача"}</small></span>
            <div className="item-actions">{!task.goal_subtask_id && <button type="button" onClick={() => setEditor(editorFor(task))} aria-label={`Редактировать задачу «${task.title}»`}>✎</button>}<button type="button" onClick={() => deleteTask(task)} aria-label={`Удалить задачу «${task.title}»`}>×</button></div>
          </div>)}</div>}
        </Panel>

        <Panel title={editor.task ? "Редактировать задачу" : "Новая задача"} description={`Дата начала: ${new Intl.DateTimeFormat("ru-RU").format(selectedDate)}`} tone="lilac">
          <form className="recurrence-form" onSubmit={submitEditor}>
            <label><span>Название</span><input value={editor.title} maxLength={200} required onChange={(event) => setEditor({ ...editor, title: event.target.value })}/></label>
            <label><span>Повторение</span><select value={editor.repeatType} onChange={(event) => setEditor({ ...editor, repeatType: event.target.value as RepeatType })}>{repeatOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            {editor.repeatType === "weekdays" && <fieldset className="weekday-choices"><legend>Дни недели</legend>{weekdays.map((day, index) => <label key={day}><input type="checkbox" checked={editor.weekdays.includes(index)} onChange={() => setEditor({ ...editor, weekdays: editor.weekdays.includes(index) ? editor.weekdays.filter((item) => item !== index) : [...editor.weekdays, index].sort() })}/><span>{day}</span></label>)}</fieldset>}
            {editor.repeatType.startsWith("interval_") && <label><span>Интервал, {intervalLabel}</span><input type="number" min={1} max={365} value={editor.interval} onChange={(event) => setEditor({ ...editor, interval: Number(event.target.value) })}/></label>}
            {editor.repeatType !== "none" && <label><span>Дата окончания (необязательно)</span><input type="date" min={selectedKey} value={editor.endDate} onChange={(event) => setEditor({ ...editor, endDate: event.target.value })}/></label>}
            <div className="recurrence-actions"><button type="submit" disabled={busy}>{editor.task ? "Сохранить" : "Добавить задачу"}</button>{editor.task && <button type="button" onClick={() => setEditor(blankEditor(selectedDate))}>Отмена</button>}</div>
          </form>
        </Panel>
      </div>
    </div>

    {pending && <div className="scope-backdrop" role="presentation"><div className="scope-dialog" role="dialog" aria-modal="true" aria-labelledby="scope-title"><span>Повторяющаяся задача</span><h2 id="scope-title">{pending.kind === "delete" ? "Что удалить?" : "Что изменить?"}</h2><p>История выполненных задач за прошлые даты сохранится.</p><div><button type="button" disabled={busy} onClick={() => resolveScope("single")}>Только эту задачу</button><button type="button" disabled={busy} onClick={() => resolveScope("future")}>Эту и все будущие</button><button type="button" onClick={() => setPending(null)}>Отмена</button></div></div></div>}
  </>;
}
