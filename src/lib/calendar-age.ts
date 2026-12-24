// Calendar labels use local "today". Store and compare dates without time-of-day.
export function localDate(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function calendarAge(start: string, today: string): string {
  const birth = new Date(start);
  const end = new Date(today);
  if (!Number.isFinite(birth.getTime()) || !Number.isFinite(end.getTime()) || end < birth) return '—';
  const year = end.getUTCFullYear();
  const month = end.getUTCMonth();
  let months = (year - birth.getUTCFullYear()) * 12 + month - birth.getUTCMonth();
  // A Jan 31 birthday reaches one calendar month on the last day of February.
  function anniversary(m: number) {
    const lastDay = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    return Date.UTC(year, m, Math.min(birth.getUTCDate(), lastDay));
  }
  let anchor = anniversary(month);
  if (anchor > end.getTime()) {
    months--;
    anchor = anniversary(month - 1);
  }
  const days = (end.getTime() - anchor) / 86400000;
  const parts = [];
  if (months >= 12) parts.push(Math.floor(months / 12) + ' 年');
  if (months % 12) parts.push(months % 12 + ' 月');
  parts.push(days + ' 天');
  return parts.join(' ');
}
