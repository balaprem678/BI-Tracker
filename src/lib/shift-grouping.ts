export type GroupableShift = {
  clockIn: string;
  clockOut: string | null;
  hours: number;
  note?: string | null;
  clockInLocationName?: string | null;
  clockOutLocationName?: string | null;
  clockInAccuracy?: number | null;
  clockOutAccuracy?: number | null;
};

export type GroupedShiftDay<T extends GroupableShift> = {
  date: string;
  shifts: T[];
  totalHours: number;
  firstClockIn: string;
  lastClockOut: string | null;
  hasActiveShift: boolean;
  firstInLocation: string | null;
  firstInAccuracy: number | null;
  lastOutLocation: string | null;
  lastOutAccuracy: number | null;
};

export function getShiftDateKey(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  } catch {
    return String(iso).slice(0, 10);
  }
}

/**
 * Groups shift records by calendar date (IST), keeping dates sorted newest-first
 * and sessions within each day sorted chronologically (earliest to latest).
 */
export function groupShiftsByDate<T extends GroupableShift>(shifts: T[]): GroupedShiftDay<T>[] {
  const map = new Map<string, T[]>();

  for (const s of shifts) {
    const dateKey = getShiftDateKey(s.clockIn);
    const list = map.get(dateKey) ?? [];
    list.push(s);
    map.set(dateKey, list);
  }

  const groups: GroupedShiftDay<T>[] = [];
  for (const [date, dayShifts] of map.entries()) {
    // Chronological order within the day (Session #1 -> #N)
    const sorted = [...dayShifts].sort(
      (a, b) => new Date(a.clockIn).getTime() - new Date(b.clockIn).getTime(),
    );

    const totalHours =
      Math.round(sorted.reduce((sum, s) => sum + (Number(s.hours) || 0), 0) * 100) / 100;

    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const hasActiveShift = sorted.some((s) => !s.clockOut);

    groups.push({
      date,
      shifts: sorted,
      totalHours,
      firstClockIn: first.clockIn,
      lastClockOut: hasActiveShift ? null : last.clockOut,
      hasActiveShift,
      firstInLocation: first.clockInLocationName ?? null,
      firstInAccuracy: first.clockInAccuracy ?? null,
      lastOutLocation: hasActiveShift ? null : (last.clockOutLocationName ?? null),
      lastOutAccuracy: hasActiveShift ? null : (last.clockOutAccuracy ?? null),
    });
  }

  // Sort days newest-first
  return groups.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
