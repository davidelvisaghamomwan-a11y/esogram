/** Convert the administrator's device-local date and time to an exact UTC instant. */
export function localScheduleToIso(date: string, time: string, now = Date.now()): string | null {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const clock = /^(\d{2}):(\d{2})$/.exec(time);
  if (!day || !clock) return null;
  const [, year, month, dateOfMonth] = day.map(Number);
  const [, hour, minute] = clock.map(Number);
  if (year < 1970 || month < 1 || month > 12 || dateOfMonth < 1 || dateOfMonth > 31 || hour > 23 || minute > 59) return null;
  const result = new Date(year, month - 1, dateOfMonth, hour, minute);
  // Reject invalid dates and local times skipped by a daylight-saving change.
  if (result.getFullYear() !== year || result.getMonth() !== month - 1 || result.getDate() !== dateOfMonth || result.getHours() !== hour || result.getMinutes() !== minute || result.getTime() <= now) return null;
  return result.toISOString();
}

export function defaultLocalSchedule(now = Date.now()): { date: string; time: string } {
  const next = new Date(now + 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return { date: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`, time: `${pad(next.getHours())}:${pad(next.getMinutes())}` };
}
