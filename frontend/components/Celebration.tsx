"use client";

export type CelebrationKind = "task" | "goal";
export type CelebrationState = { id: number; kind: CelebrationKind; message: string };

const taskMessages = [
  "Ох, какая молодец! 💜",
  "Ты супер! ✨",
  "Ещё одна победа!",
  "Умница! Так держать!",
  "Минус одна задача. Красота!",
  "Молодец, малышка!",
  "Красотка!",
  "Удачного дня!"
];

export function celebrationMessage(kind: CelebrationKind) {
  if (kind === "goal") return "Поздравляю тебя, мой босс! 💜";
  const randomValue = crypto.getRandomValues(new Uint32Array(1))[0];
  return taskMessages[randomValue % taskMessages.length];
}

export function Celebration({ value }: { value: CelebrationState }) {
  const confettiCount = value.kind === "goal" ? 20 : 8;
  return <div className={`task-celebration ${value.kind === "goal" ? "goal-celebration" : ""}`} key={value.id} role="status" aria-live="polite" aria-atomic="true">
    <span className="celebration-glow" aria-hidden="true"/>
    <span className="celebration-check" aria-hidden="true">{value.kind === "goal" ? "✦" : "✓"}</span>
    <strong>{value.message}</strong>
    <span className="celebration-confetti" aria-hidden="true">{Array.from({ length: confettiCount }, (_, index) => <i key={index}/>)}</span>
  </div>;
}
