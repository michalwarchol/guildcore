export function moveBefore(
  ids: string[],
  sourceId: string,
  targetId: string,
): string[] | null {
  const from = ids.indexOf(sourceId);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) {
    return null;
  }
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, sourceId);
  return next;
}
