/** 시작~종료 시간(시). 야간 근무는 +24h. */
export function hoursBetween(start: string | null | undefined, end: string | null | undefined) {
  if (!start || !end) return 0;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  let mins = eh * 60 + em - (sh * 60 + sm);
  if (mins <= 0) mins += 24 * 60;
  return mins / 60;
}

/** 휴게 차감 후 실근무시간 (급여 집계용으로 schedule.workHours에 저장) */
export function netWorkHours(
  start: string | null | undefined,
  end: string | null | undefined,
  breakMinutes = 0,
) {
  const raw = hoursBetween(start, end);
  const net = Math.max(0, raw - Math.max(0, breakMinutes) / 60);
  return Math.round(net * 100) / 100;
}

export function datesInMonthByWeekdays(year: number, month: number, weekdays: number[]) {
  const wanted = new Set(weekdays);
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dates: string[] = [];
  for (let day = 1; day <= days; day += 1) {
    const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (!wanted.has(dow)) continue;
    const mm = String(month).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    dates.push(`${year}-${mm}-${dd}`);
  }
  return dates;
}

export const BREAK_OPTIONS = [
  { minutes: 0, label: "없음" },
  { minutes: 30, label: "30분" },
  { minutes: 60, label: "1시간" },
  { minutes: 90, label: "1시간 30분" },
  { minutes: 120, label: "2시간" },
] as const;

export function isWeekendDow(dow: number) {
  return dow === 0 || dow === 6;
}

export function utcDowFromWorkDate(workDate: string) {
  return new Date(`${workDate.slice(0, 10)}T00:00:00.000Z`).getUTCDay();
}

/** 평일 90분, 주말(토·일) 0분 */
export function defaultBreakMinutesForDow(dow: number) {
  return isWeekendDow(dow) ? 0 : 90;
}

export function defaultBreakMinutesForWorkDate(workDate: string) {
  return defaultBreakMinutesForDow(utcDowFromWorkDate(workDate));
}

/** 저장된 실근무시간으로 휴게(분) 추정 — 편집 UI용 */
export function inferBreakMinutesFromWorkHours(
  start: string | null | undefined,
  end: string | null | undefined,
  workHours: number | string | null | undefined,
  workDate: string,
) {
  if (!start || !end) return String(defaultBreakMinutesForWorkDate(workDate));
  const raw = hoursBetween(start, end);
  const stored = workHours != null && workHours !== "" ? Number(workHours) : NaN;
  if (Number.isFinite(stored) && raw > 0) {
    const inferred = Math.round((raw - stored) * 60);
    if (inferred >= 0) {
      const exact = BREAK_OPTIONS.find((o) => o.minutes === inferred);
      if (exact) return String(exact.minutes);
      const closest = BREAK_OPTIONS.reduce((best, o) =>
        Math.abs(o.minutes - inferred) < Math.abs(best.minutes - inferred) ? o : best,
      );
      if (Math.abs(closest.minutes - inferred) <= 5) return String(closest.minutes);
      return String(Math.max(0, inferred));
    }
  }
  return String(defaultBreakMinutesForWorkDate(workDate));
}

type DayTimePayload = { startTime?: string; endTime?: string; breakMinutes?: number | string };

export function breakMinutesForBulkDay(
  dow: number,
  dayTimes: Record<string, DayTimePayload>,
  legacyBreakMinutes?: number,
) {
  const fromDay = dayTimes[String(dow)]?.breakMinutes;
  if (fromDay !== undefined && fromDay !== "") return Number(fromDay);
  if (legacyBreakMinutes !== undefined && legacyBreakMinutes !== null && !isWeekendDow(dow)) {
    return legacyBreakMinutes;
  }
  return defaultBreakMinutesForDow(dow);
}
