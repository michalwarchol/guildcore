/** Steam playtime in minutes, as "45 min" or "12 h". */
export function formatPlaytime(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  return `${Math.round(minutes / 60).toLocaleString('en-US')} h`;
}

export function describePlaytime(
  totalMinutes: number,
  recentMinutes: number,
): string {
  const total = `${formatPlaytime(totalMinutes)} total`;
  return recentMinutes > 0
    ? `${total} · ${formatPlaytime(recentMinutes)} past 2 weeks`
    : total;
}
