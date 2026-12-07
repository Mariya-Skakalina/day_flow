import { CalendarProgress, progressTone, sameDate } from "@/lib/calendar";

type Props = {
  date: Date;
  selectedDate: Date;
  today: Date;
  progress?: CalendarProgress;
  variant?: "mini" | "full";
  onSelect: (date: Date) => void;
};

export function CalendarDayButton({ date, selectedDate, today, progress, variant = "mini", onSelect }: Props) {
  const label = new Intl.DateTimeFormat("ru-RU", { dateStyle: "long" }).format(date);
  return <button
    type="button"
    className={`calendar-day ${variant === "full" ? "calendar-day-full" : ""} ${progressTone(progress)} ${sameDate(date, selectedDate) ? "is-selected" : ""} ${sameDate(date, today) ? "is-today" : ""}`}
    aria-label={`${label}${progress ? `, выполнено ${progress.completed} из ${progress.total}` : ", задач нет"}`}
    aria-pressed={sameDate(date, selectedDate)}
    onClick={() => onSelect(date)}
  >
    <span>{date.getDate()}</span>
    {variant === "full" && progress && <small>{progress.completed}/{progress.total}</small>}
  </button>;
}
