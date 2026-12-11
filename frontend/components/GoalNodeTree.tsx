"use client";

import { FormEvent, useState } from "react";

import { CompletionMark } from "@/components/CompletionStyle";
import type { Goal } from "@/components/GoalsWorkspace";
import { FlatGoalNode, GoalNode } from "@/lib/goalTree";

export type TreeGoal = Goal;

export type GoalTreeHandlers = {
  busy: string;
  editingKey: string;
  editValue: string;
  onEditValue: (value: string) => void;
  onStartEdit: (key: string, value: string) => void;
  onCancelEdit: () => void;
  onSave: (goal: TreeGoal, node: FlatGoalNode) => void;
  onDelete: (goal: TreeGoal, node: FlatGoalNode) => void;
  onComplete: (node: FlatGoalNode) => void;
  onAdd: (goal: TreeGoal, event: FormEvent<HTMLFormElement>, parentId: number | null, isGroup: boolean) => void;
  onBulk: (goal: TreeGoal, parentId: number | null) => void;
  openGroups: Set<number>;
  onToggleGroup: (id: number) => void;
  leavingSubtasks: Set<number>;
};

function InlineEdit({ goal, node, label, handlers }: { goal: TreeGoal; node: FlatGoalNode; label: string; handlers: GoalTreeHandlers }) {
  return <form className="item-edit" onSubmit={(event) => { event.preventDefault(); handlers.onSave(goal, node); }}>
    <label className="sr-only" htmlFor={`node-title-${node.id}`}>{label}</label>
    <input id={`node-title-${node.id}`} value={handlers.editValue} autoFocus maxLength={200} onChange={(event) => handlers.onEditValue(event.target.value)}/>
    <button type="submit">Сохранить</button>
    <button type="button" onClick={handlers.onCancelEdit}>Отмена</button>
  </form>;
}

function LeafRow({ goal, node, handlers }: { goal: TreeGoal; node: FlatGoalNode; handlers: GoalTreeHandlers }) {
  const editKey = `subtask-${node.id}`;
  if (node.is_completed) {
    return <div className="completed-subtask">
      {handlers.editingKey === editKey ? <InlineEdit goal={goal} node={node} label="Название подзадачи" handlers={handlers}/> : <>
        <span>✓ {node.title}</span>
        <div className="item-actions">
          <button type="button" aria-label={`Редактировать подзадачу «${node.title}»`} onClick={() => handlers.onStartEdit(editKey, node.title)}>✎</button>
          <button type="button" aria-label={`Удалить подзадачу «${node.title}»`} onClick={() => handlers.onDelete(goal, node)}>×</button>
        </div>
      </>}
    </div>;
  }
  const leaving = handlers.leavingSubtasks.has(node.id);
  return <div className={`goal-subtask-row ${leaving ? "is-leaving" : ""}`}>
    <button type="button" className="completion-toggle" aria-label={`Выполнить подзадачу «${node.title}»`} aria-pressed="false" disabled={handlers.busy === `subtask-${node.id}` || leaving} onClick={() => handlers.onComplete(node)}><CompletionMark/></button>
    {handlers.editingKey === editKey ? <InlineEdit goal={goal} node={node} label="Название подзадачи" handlers={handlers}/> : <>
      <span>{node.title}</span>
      <div className="item-actions">
        <button type="button" aria-label={`Редактировать подзадачу «${node.title}»`} onClick={() => handlers.onStartEdit(editKey, node.title)}>✎</button>
        <button type="button" aria-label={`Удалить подзадачу «${node.title}»`} onClick={() => handlers.onDelete(goal, node)}>×</button>
      </div>
    </>}
  </div>;
}

function NodeList({ goal, nodes, handlers }: { goal: TreeGoal; nodes: GoalNode[]; handlers: GoalTreeHandlers }) {
  const completed = nodes.filter((node) => !node.is_group && node.is_completed);
  return <>
    {nodes.map((node) => node.is_group
      ? <GroupRow key={node.id} goal={goal} node={node} handlers={handlers}/>
      : node.is_completed ? null : <LeafRow key={node.id} goal={goal} node={node} handlers={handlers}/>)}
    {completed.length > 0 && <details className="completed-subtasks"><summary>Выполненные шаги · {completed.length}</summary><div>{completed.map((node) => <LeafRow key={node.id} goal={goal} node={node} handlers={handlers}/>)}</div></details>}
  </>;
}

function GroupRow({ goal, node, handlers }: { goal: TreeGoal; node: GoalNode; handlers: GoalTreeHandlers }) {
  const [adding, setAdding] = useState<"leaf" | "group" | null>(null);
  const open = handlers.openGroups.has(node.id);
  const editKey = `subtask-${node.id}`;
  const progress = node.progress ?? 0;
  return <div className="goal-group">
    <div className="goal-group-row">
      <button type="button" className="goal-group-toggle" aria-expanded={open} aria-label={open ? `Свернуть «${node.title}»` : `Раскрыть «${node.title}»`} onClick={() => handlers.onToggleGroup(node.id)}>
        <svg className="folder-chevron-icon" viewBox="0 0 20 20" aria-hidden="true"><path d={open ? "m5 7.5 5 5 5-5" : "m7.5 5 5 5-5 5"}/></svg>
      </button>
      {handlers.editingKey === editKey ? <InlineEdit goal={goal} node={node} label="Название группы" handlers={handlers}/> : <>
        <span className="goal-group-title">{node.title}</span>
        <span className="goal-group-count">{node.completed_count ?? 0} из {node.total_count ?? 0}</span>
        <span className="goal-group-progress" aria-label={`Прогресс группы ${progress}%`}><span style={{ width: `${progress}%` }}/></span>
        <div className="item-actions">
          <button type="button" aria-label={`Добавить задание в «${node.title}»`} onClick={() => setAdding(adding === "leaf" ? null : "leaf")}>+</button>
          <button type="button" aria-label={`Добавить подгруппу в «${node.title}»`} onClick={() => setAdding(adding === "group" ? null : "group")}>⊞</button>
          <button type="button" aria-label={`Массовое добавление в «${node.title}»`} onClick={() => handlers.onBulk(goal, node.id)}>≡</button>
          <button type="button" aria-label={`Редактировать «${node.title}»`} onClick={() => handlers.onStartEdit(editKey, node.title)}>✎</button>
          <button type="button" aria-label={`Удалить «${node.title}»`} onClick={() => handlers.onDelete(goal, node)}>×</button>
        </div>
      </>}
    </div>
    {open && <div className="goal-group-children">
      <NodeList goal={goal} nodes={node.children} handlers={handlers}/>
      {adding && <form className="goal-subtask-create" onSubmit={(event) => { handlers.onAdd(goal, event, node.id, adding === "group"); setAdding(null); }}>
        <label className="sr-only" htmlFor={`new-in-group-${node.id}`}>{adding === "group" ? "Новая подгруппа" : "Новое задание"}</label>
        <input id={`new-in-group-${node.id}`} name="title" maxLength={200} placeholder={adding === "group" ? "Название подгруппы" : "Название задания"} required/>
        <button type="submit" disabled={handlers.busy === `subtask-create-${goal.id}`}>+ Добавить</button>
      </form>}
      {node.children.length === 0 && !adding && <p className="goal-group-empty">Пока пусто — добавьте задание или подгруппу.</p>}
    </div>}
  </div>;
}

export function GoalNodeTree({ goal, nodes, handlers }: { goal: TreeGoal; nodes: GoalNode[]; handlers: GoalTreeHandlers }) {
  return <div className="goal-tree"><NodeList goal={goal} nodes={nodes} handlers={handlers}/></div>;
}
