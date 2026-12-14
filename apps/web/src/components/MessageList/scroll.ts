export const SCROLL_EDGE_PX = 48;

export function isNearEdge(offset: number): boolean {
  return offset < SCROLL_EDGE_PX;
}

export function isNearBottom(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
): boolean {
  return isNearEdge(scrollHeight - scrollTop - clientHeight);
}

export function contentOverflows(
  scrollHeight: number,
  clientHeight: number,
): boolean {
  return scrollHeight - clientHeight > SCROLL_EDGE_PX;
}

export function scrollTopAfterPrepend(
  previousHeight: number,
  nextHeight: number,
  scrollTop: number,
): number {
  return scrollTop + (nextHeight - previousHeight);
}

/** More than a screen above the newest message: worth a way back down. */
export function isFarFromBottom(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
): boolean {
  return scrollHeight - scrollTop - clientHeight > clientHeight;
}
