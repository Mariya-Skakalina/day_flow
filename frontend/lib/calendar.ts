export type CalendarProgress = { date: string; total: number; completed: number; progress: number };

export function dateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function sameDate(left: Date, right: Date) {
  return dateKey(left) === dateKey(right);
}

export function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthCells(month: Date) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const leading = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const days = new Date(year, monthIndex + 1, 0).getDate();
  return Array.from({ length: 42 }, (_, index) => {
    const day = index - leading + 1;
    return day > 0 && day <= days ? new Date(year, monthIndex, day) : null;
  });
}

export function progressTone(progress?: CalendarProgress) {
  if (!progress) return "progress-none";
  if (progress.progress === 0) return "progress-zero";
  if (progress.progress <= 25) return "progress-25";
  if (progress.progress <= 50) return "progress-50";
  if (progress.progress <= 75) return "progress-75";
  if (progress.progress < 100) return "progress-99";
  return "progress-100";
}
