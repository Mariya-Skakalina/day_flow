"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { EmptyState, PageHeader, Panel } from "@/components/DashboardPrimitives";
import { api, errorMessage } from "@/lib/api";

type ActualItem = { id: number; kind: "task" | "goal_subtask"; title: string; goal_title: string | null; completed_on: string };
type Bucket = { start: string; end: string; count: number; cumulative: number; items: ActualItem[] };
type CalendarDay = { date: string; total: number; completed: number; progress: number | null };
type GoalProgress = { id: number; title: string; completed_count: number; total_count: number; progress: number };
type CompletedGoal = { event_id: number; goal_id: number; title: string; completed_on: string };
type CompletedSubtask = { id: number; goal_id: number; goal_title: string; title: string; completed_on: string };
type HabitStat = { id: number; title: string; completed_days: number; applicable_days: number; progress: number | null; days: { date: string; completed: boolean }[] };
type StatisticsData = {
  period: { start: string; end: string; days: number };
  summary: { completed_tasks: number; plan_progress: number | null; planned_total: number; planned_completed: number; active_days: number; completed_goals: number };
  activity: { granularity: "day" | "week" | "month"; buckets: Bucket[] };
  calendar: CalendarDay[];
  goals: { active: GoalProgress[]; completed: CompletedGoal[]; completed_subtasks: CompletedSubtask[] };
  habits: HabitStat[];
};

type Preset = "today" | "3" | "7" | "30" | "custom";

function dateValue(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftDays(value: Date, amount: number) {
  const shifted = new Date(value);
  shifted.setDate(shifted.getDate() + amount);
  return shifted;
}

function shortDate(value: string) {
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "short" }).format(new Date(`${value}T12:00:00`));
}

function longDate(value: string) {
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${value}T12:00:00`));
}

function periodFor(preset: Exclude<Preset, "custom">) {
  const today = new Date();
  const days = preset === "today" ? 1 : Number(preset);
  return { start: dateValue(shiftDays(today, -(days - 1))), end: dateValue(today) };
}

function heatTone(progress: number | null) {
  if (progress === null) return "heat-none";
  if (progress === 0) return "heat-zero";
  if (progress <= 25) return "heat-25";
  if (progress <= 50) return "heat-50";
  if (progress <= 75) return "heat-75";
  if (progress < 100) return "heat-99";
  return "heat-100";
}

function MetricCard({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: string }) {
  return <article className={`stat-metric ${tone}`}><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>;
}

function CompletedList({ items }: { items: ActualItem[] }) {
  if (!items.length) return <p className="stat-neutral">В этот день фактических выполнений нет.</p>;
  return <ul className="stat-completed-list">{items.map((item) => <li key={`${item.kind}-${item.id}`}><span aria-hidden="true">✓</span><div><strong>{item.title}</strong>{item.goal_title && <small>{item.goal_title}</small>}</div><time>{shortDate(item.completed_on)}</time></li>)}</ul>;
}

function axisTicks(maximum: number) {
  if (maximum <= 0) return [0];
  const step = Math.max(1, Math.ceil(maximum / 4));
  const top = step * 4;
  return Array.from({ length: 5 }, (_, index) => top - index * step);
}

function CumulativeChart({ buckets }: { buckets: Bucket[] }) {
  const maximum = Math.max(0, ...buckets.map((bucket) => bucket.cumulative));
  const scaleMaximum = Math.max(1, axisTicks(maximum)[0]);
  const left = 58;
  const right = 970;
  const top = 28;
  const bottom = 210;
  const points = buckets.map((bucket, index) => ({
    x: buckets.length === 1 ? (left + right) / 2 : left + index * (right - left) / (buckets.length - 1),
    y: bottom - bucket.cumulative / scaleMaximum * (bottom - top),
    bucket,
  }));
  const labelStep = Math.max(1, Math.ceil(buckets.length / 8));

  return <div className="cumulative-chart" role="img" aria-label="Накопительное количество выполненных обычных задач">
    <svg viewBox="0 0 1000 260">
      {axisTicks(maximum).map((tick) => {
        const y = bottom - tick / scaleMaximum * (bottom - top);
        return <g key={tick}><line x1={left} x2={right} y1={y} y2={y} className="cumulative-grid-line"/><text x={42} y={y + 4} textAnchor="end" className="cumulative-y-label">{tick}</text></g>;
      })}
      <polyline points={points.map((point) => `${point.x},${point.y}`).join(" ")} className="cumulative-line"/>
      {points.map((point, index) => <g key={`${point.bucket.start}-${point.bucket.end}`}>
        <circle cx={point.x} cy={point.y} r="5" className="cumulative-dot"><title>{`${shortDate(point.bucket.start)}: накопительно ${point.bucket.cumulative}`}</title></circle>
        {(index % labelStep === 0 || index === points.length - 1) && <text x={point.x} y={Math.max(16, point.y - 12)} textAnchor="middle" className="cumulative-value">{point.bucket.cumulative}</text>}
        {(index % labelStep === 0 || index === points.length - 1) && <text x={point.x} y={242} textAnchor="middle" className="cumulative-x-label">{shortDate(point.bucket.start)}</text>}
      </g>)}
    </svg>
  </div>;
}

export function StatisticsWorkspace() {
  const initial = useMemo(() => periodFor("7"), []);
  const [preset, setPreset] = useState<Preset>("7");
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [result, setResult] = useState<{ key: string; data: StatisticsData } | null>(null);
  const [requestError, setRequestError] = useState<{ key: string; message: string } | null>(null);
  const [reload, setReload] = useState(0);
  const [selectedBucket, setSelectedBucket] = useState<number | null>(null);
  const invalidRange = !start || !end || start > end;
  const requestKey = `${start}:${end}:${reload}`;
  const data = result?.key === requestKey ? result.data : null;
  const error = invalidRange ? (start && end ? "Начальная дата не может быть позже конечной." : "Выберите обе даты периода.") : requestError?.key === requestKey ? requestError.message : "";
  const loading = !invalidRange && !data && !error;

  useEffect(() => {
    if (invalidRange) return;
    let active = true;
    api<StatisticsData>(`/api/statistics/overview/?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`)
      .then((result) => {
        if (!active) return;
        setResult({ key: requestKey, data: result });
        setRequestError(null);
        setSelectedBucket(null);
      })
      .catch((error) => active && setRequestError({ key: requestKey, message: errorMessage(error) }));
    return () => { active = false; };
  }, [start, end, invalidRange, requestKey]);

  function selectPreset(next: Preset) {
    setPreset(next);
    if (next !== "custom") {
      const period = periodFor(next);
      setStart(period.start);
      setEnd(period.end);
    }
  }

  const maxActivity = Math.max(0, ...(data?.activity.buckets.map((bucket) => bucket.count) ?? [0]));
  const barTicks = axisTicks(maxActivity);
  const barScaleMaximum = Math.max(1, barTicks[0]);
  const selected = selectedBucket === null ? null : data?.activity.buckets[selectedBucket] ?? null;
  const hasAnyData = Boolean(data && (data.summary.planned_total || data.summary.completed_tasks || data.summary.completed_goals || data.goals.active.length || data.habits.length));

  return <>
    <PageHeader eyebrow="Наблюдение" title="Статистика" description="Спокойный обзор задач, целей и привычек по вашим реальным данным."/>
    <section className="period-filter" aria-label="Период статистики">
      <div className="period-presets" role="group" aria-label="Быстрый выбор периода">
        {([['today', 'Сегодня'], ['3', '3 дня'], ['7', '7 дней'], ['30', '30 дней'], ['custom', 'Свой период']] as const).map(([value, label]) => <button key={value} type="button" className={preset === value ? "is-active" : ""} aria-pressed={preset === value} onClick={() => selectPreset(value)}>{label}</button>)}
      </div>
      {preset === "custom" && <div className="custom-period">
        <label>С <input aria-label="Начальная дата" type="date" value={start} max={end || undefined} onChange={(event) => setStart(event.target.value)}/></label>
        <label>По <input aria-label="Конечная дата" type="date" value={end} min={start || undefined} onChange={(event) => setEnd(event.target.value)}/></label>
      </div>}
    </section>
    {error && <div className="statistics-error" role="alert"><span>{error}</span><button type="button" onClick={() => setReload((value) => value + 1)} disabled={invalidRange}>Повторить</button></div>}
    {loading && <div className="statistics-loading" role="status">Собираем статистику за выбранный период…</div>}
    {!loading && data && !error && <>
      <div className="statistics-period-caption">{data.period.start === data.period.end ? longDate(data.period.start) : `${longDate(data.period.start)} — ${longDate(data.period.end)}`}</div>
      <div className="stat-metric-grid">
        <MetricCard label="Выполнено задач" value={String(data.summary.completed_tasks)} hint="фактические уникальные выполнения" tone="olive"/>
        <MetricCard label="Выполнение плана" value={data.summary.plan_progress === null ? "Нет задач" : `${data.summary.plan_progress}%`} hint={data.summary.planned_total ? `${data.summary.planned_completed} из ${data.summary.planned_total} появлений` : "за период ничего не запланировано"} tone="lilac"/>
        <MetricCard label="Активные дни" value={String(data.summary.active_days)} hint="дни хотя бы с одним выполнением" tone="peach"/>
        <MetricCard label="Завершено целей" value={String(data.summary.completed_goals)} hint="события завершения за период" tone="sand"/>
      </div>
      {!hasAnyData && <div className="statistics-empty"><EmptyState title="За период данных нет" description="Здесь появятся только реальные выполнения и запланированные задачи выбранного периода." compact/></div>}
      <div className="statistics-main-grid">
        <Panel title="Динамика выполнения" description={data.period.days === 1 ? "Задачи, фактически выполненные в выбранный день." : "Количество фактических выполнений; выберите столбец, чтобы увидеть задачи."}>
          {data.period.days === 1 ? <CompletedList items={data.activity.buckets[0]?.items ?? []}/> : <>
            <div className="activity-chart-frame">
              <div className="activity-y-axis" aria-hidden="true">{barTicks.map((tick) => <span key={tick}>{tick}</span>)}</div>
              <div className="activity-chart" role="group" aria-label="График выполненных обычных задач">
              {data.activity.buckets.map((bucket, index) => <button type="button" key={`${bucket.start}-${bucket.end}`} className={selectedBucket === index ? "is-selected" : ""} title={`${bucket.start === bucket.end ? longDate(bucket.start) : `${shortDate(bucket.start)} — ${shortDate(bucket.end)}`}: ${bucket.count}`} aria-label={`${bucket.start === bucket.end ? longDate(bucket.start) : `Период с ${longDate(bucket.start)} по ${longDate(bucket.end)}`}: выполнено ${bucket.count}`} aria-pressed={selectedBucket === index} onClick={() => setSelectedBucket(index)}><span className="activity-value">{bucket.count}</span>{bucket.count > 0 && <i style={{ height: `${bucket.count / barScaleMaximum * 100}%` }}/>}<small>{shortDate(bucket.start)}</small></button>)}
              </div>
            </div>
            {selected && <div className="activity-details"><h3>{selected.start === selected.end ? longDate(selected.start) : `${shortDate(selected.start)} — ${shortDate(selected.end)}`}</h3><CompletedList items={selected.items}/></div>}
          </>}
        </Panel>
        <Panel title="Календарь активности" description="Насыщенность показывает долю закрытых запланированных задач." tone="olive">
          <div className="activity-heatmap" style={{ "--start-offset": (new Date(`${data.period.start}T12:00:00`).getDay() + 6) % 7 } as React.CSSProperties}>
            {data.calendar.map((day, index) => <span key={day.date} className={`${heatTone(day.progress)} ${index === 0 ? "is-first" : ""}`} title={`${longDate(day.date)}: ${day.total ? `${day.completed} из ${day.total}, ${day.progress}%` : "задач нет"}`} aria-label={`${longDate(day.date)}: ${day.total ? `выполнено ${day.completed} из ${day.total}` : "задач нет"}`}><b>{new Date(`${day.date}T12:00:00`).getDate()}</b></span>)}
          </div>
          <div className="heat-legend"><span>Нет задач</span>{["heat-none", "heat-zero", "heat-25", "heat-50", "heat-75", "heat-99", "heat-100"].map((tone) => <i key={tone} className={tone}/>)}<span>100%</span></div>
        </Panel>
      </div>
      <Panel title="Накопительная динамика задач дня" description="Сумма выполненных обычных задач с начала выбранного периода." tone="lilac" className="cumulative-panel">
        <CumulativeChart buckets={data.activity.buckets}/>
      </Panel>
      <div className="statistics-detail-grid">
        <Panel title="Прогресс по целям" description="Текущее состояние активных целей на момент просмотра." tone="lilac">
          {data.goals.active.length ? <div className="stat-goals">{data.goals.active.map((goal) => <Link href={`/goals#goal-${goal.id}`} key={goal.id} className="stat-goal"><div><strong>{goal.title}</strong><span>{goal.completed_count} из {goal.total_count} подзадач</span></div><b>{goal.progress}%</b><i><span style={{ width: `${goal.progress}%` }}/></i></Link>)}</div> : <p className="stat-neutral">Активных целей сейчас нет.</p>}
          <div className="stat-period-results"><h3>Завершено за период</h3>{!data.goals.completed.length && !data.goals.completed_subtasks.length ? <p className="stat-neutral">Завершённых целей и подзадач за период нет.</p> : <>{data.goals.completed.map((goal) => <Link href="/goals" key={goal.event_id}><span>Цель</span><strong>{goal.title}</strong><time>{shortDate(goal.completed_on)}</time></Link>)}{data.goals.completed_subtasks.map((subtask) => <Link href={`/goals#goal-${subtask.goal_id}`} key={subtask.id}><span>Подзадача</span><strong>{subtask.title}<small>{subtask.goal_title}</small></strong><time>{shortDate(subtask.completed_on)}</time></Link>)}</>}</div>
        </Panel>
        <Panel title="Привычки за период" description="Только применимые дни: без дат до создания привычки и будущих дат." tone="peach">
          {data.habits.length ? <div className="stat-habits">{data.habits.map((habit) => <article key={habit.id}><div><strong>{habit.title}</strong><span>{habit.applicable_days ? `${habit.completed_days} из ${habit.applicable_days} дней` : "Нет применимых дней"}</span><b>{habit.progress === null ? "—" : `${habit.progress}%`}</b></div>{habit.days.length ? <div className="habit-day-strip">{habit.days.map((day) => <i key={day.date} className={day.completed ? "is-completed" : ""} title={`${longDate(day.date)}: ${day.completed ? "выполнено" : "без отметки"}`}/>)}</div> : <p className="stat-neutral">В выбранном периоде применимых дней нет.</p>}</article>)}</div> : <p className="stat-neutral">Привычки ещё не добавлены.</p>}
        </Panel>
      </div>
    </>}
  </>;
}
