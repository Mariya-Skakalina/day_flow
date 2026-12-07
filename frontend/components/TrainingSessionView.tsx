"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";

import { api, errorMessage } from "@/lib/api";
import { CardStatus, LanguageCard, LanguageFolder, TrainingMode, TrainingSession, TrainingTask, TRAINING_MODES } from "@/lib/flashcards";

type Setup = { count: "10" | "20" | "50" | "all"; mode: TrainingMode };
type Result = { is_correct: boolean; is_skipped: boolean; user_answer: string; correct_answer: string };

export function TrainingSessionView({ folder, sourceStatus, cards, retryIds, onClose, onChanged }: { folder: LanguageFolder; sourceStatus: "review" | "archived"; cards: LanguageCard[]; retryIds?: number[]; onClose: () => void; onChanged: () => void }) {
  const [setup, setSetup] = useState<Setup>({ count: "10", mode: "to_target" });
  const [session, setSession] = useState<TrainingSession | null>(null);
  const [task, setTask] = useState<TrainingTask | null>(null);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [nextTask, setNextTask] = useState<TrainingTask | null>(null);
  const [completed, setCompleted] = useState(false);
  const [summary, setSummary] = useState<TrainingSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function start(customIds = retryIds) {
    setLoading(true); setError("");
    try {
      const response = await api<{ session: TrainingSession; task: TrainingTask }>("/api/flashcards/training/start/", { method: "POST", body: JSON.stringify({ folder: folder.id, source_status: sourceStatus, mode: setup.mode, count: customIds ? "all" : setup.count, ...(customIds ? { card_ids: customIds } : {}) }) });
      setSession(response.session); setTask(response.task); setCompleted(false); setSummary(null); setResult(null); setAnswer("");
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setLoading(false); }
  }

  async function submit(event?: FormEvent, skipped = false) {
    event?.preventDefault(); if (!session || !task || result) return;
    setLoading(true); setError("");
    try {
      const response = await api<{ result: Result; next_task: TrainingTask | null; completed: boolean }>(`/api/flashcards/training/${session.id}/answer/`, { method: "POST", body: JSON.stringify({ answer, skipped }) });
      setResult(response.result); setNextTask(response.next_task); setCompleted(response.completed);
      if (response.completed) setSummary(await api<TrainingSession>(`/api/flashcards/training/${session.id}/`));
    } catch (caught) { setError(errorMessage(caught)); }
    finally { setLoading(false); }
  }

  function proceed() { setTask(nextTask); setNextTask(null); setResult(null); setAnswer(""); }

  async function move(status: CardStatus) {
    if (!task) return;
    try { await api(`/api/flashcards/cards/${task.card_id}/`, { method: "PATCH", body: JSON.stringify({ status }) }); onChanged(); }
    catch (caught) { setError(errorMessage(caught)); }
  }

  if (!session) return <div className="flash-modal-backdrop"><section className="training-setup flash-modal">
    <header><div><span>{sourceStatus === "archived" ? "Архивная тренировка" : "Повторение"}</span><h2>Настройка занятия</h2></div><button onClick={onClose} aria-label="Закрыть">×</button></header>
    <div className="training-setup-body">
      <fieldset><legend>Количество заданий</legend><div className="training-counts">{["10","20","50","all"].map((count) => <button type="button" key={count} className={setup.count === count ? "is-active" : ""} onClick={() => setSetup((value) => ({ ...value, count: count as Setup["count"] }))}>{count === "all" ? "Все" : count}</button>)}</div><small>Доступно карточек: {cards.length}</small></fieldset>
      <fieldset><legend>Режим тренировки</legend><div className="training-modes">{TRAINING_MODES.map((mode) => <button type="button" key={mode.value} className={setup.mode === mode.value ? "is-active" : ""} onClick={() => setSetup((value) => ({ ...value, mode: mode.value }))}><b>{mode.label}</b><span>{mode.description}</span></button>)}</div></fieldset>
      {error && <p className="flash-error" role="alert">{error}</p>}
    </div><footer><button className="secondary" onClick={onClose}>Отмена</button><button disabled={loading} onClick={() => start()}>{loading ? "Готовим…" : retryIds ? "Повторить ошибки" : "Начать тренировку"}</button></footer>
  </section></div>;

  if (completed && summary) {
    const retry = summary.answers.filter((entry) => !entry.is_correct).map((entry) => entry.card).filter((id): id is number => id !== null);
    return <div className="flash-modal-backdrop"><section className="training-result">
      <span className="result-spark" aria-hidden="true">✦</span><h2>Тренировка завершена</h2><div className="result-metrics"><div><b>{summary.total}</b><span>заданий</span></div><div><b>{summary.correct_count}</b><span>правильно</span></div><div><b>{summary.incorrect_count}</b><span>ошибки</span></div><div><b>{summary.skipped_count}</b><span>пропущено</span></div></div>
      {retry.length > 0 && <div className="training-errors"><h3>Стоит повторить</h3>{summary.answers.filter((entry) => !entry.is_correct).map((entry) => <p key={entry.id}><b>{entry.card_term}</b><span>{entry.card_translation}</span></p>)}</div>}
      <div className="result-actions"><button onClick={() => { onChanged(); onClose(); }}>К карточкам</button>{retry.length > 0 && <button onClick={() => { setSession(null); setCompleted(false); setSummary(null); start(retry); }}>Повторить ошибки</button>}</div>
    </section></div>;
  }

  return <div className="flash-modal-backdrop"><section className="training-session" aria-label="Письменная тренировка">
    <header><div><span>{task?.index} из {task?.total}</span><i><b style={{ width: `${((task?.index ?? 0) / (task?.total ?? 1)) * 100}%` }} /></i></div><button onClick={onClose} aria-label="Закрыть">×</button></header>
    {task && <div className="training-task"><p>{task.instruction}</p>{task.image_url ? <Image src={task.image_url} alt="Изображение задания" width={520} height={260} unoptimized /> : <h2>{task.prompt}</h2>}
      <form onSubmit={(event) => submit(event)}><input autoFocus disabled={Boolean(result)} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Введите ответ" aria-label="Ваш ответ" autoComplete="off" />{!result && <div><button type="button" className="secondary" onClick={() => submit(undefined, true)}>Не помню</button><button disabled={loading || !answer.trim()}>Проверить</button></div>}</form>
      {result && <div className={`answer-feedback ${result.is_correct ? "is-correct" : "is-wrong"}`}><h3>{result.is_correct ? "Правильно!" : result.is_skipped ? "Ответ пропущен" : "Пока не совпало"}</h3>{!result.is_correct && <><p>Ваш ответ: <b>{result.user_answer || "—"}</b></p><p>Правильный ответ: <b>{result.correct_answer}</b></p></>}<button onClick={completed ? undefined : proceed} disabled={completed}>{completed ? "Подводим итог…" : "Следующее задание"}</button></div>}
      <div className="training-status-actions"><span>Переместить карточку:</span><button onClick={() => move("learning")}>Изучаю</button><button onClick={() => move("review")}>Повторяю</button><button onClick={() => move("archived")}>Архив</button></div>
    </div>}
    {error && <p className="flash-error" role="alert">{error}</p>}
  </section></div>;
}
