import type { DragEvent, KeyboardEvent } from 'react';
import type { ChannelTree } from '../../api/channels';
import type { UnreadMentions } from '../../api/mentions';
import { isChannelUnread, type GuildReadState } from '../../api/read-state';
import { moveBefore } from './channel-order';

const DRAG_MIME = 'application/x-guildcore-dnd';

export type DragPayload =
  | { kind: 'channel'; id: string; sectionId: string | null }
  | { kind: 'section'; id: string };

export type DropLine =
  | { kind: 'section'; id: string; edge: 'before' | 'after' }
  | { kind: 'channels'; sectionId: string | null };

export function countChannels(tree: ChannelTree): number {
  return (
    tree.channels.length +
    tree.sections.reduce((total, section) => total + section.channels.length, 0)
  );
}

export function mentionCountsOf(
  mentions: UnreadMentions | undefined,
): Map<string, number> {
  return new Map(
    mentions?.channels.map((entry) => [entry.channelId, entry.count]) ?? [],
  );
}

export function unreadChannelIdsOf(
  readState: GuildReadState | undefined,
): Set<string> {
  return new Set(
    readState?.channels
      .filter((entry) => isChannelUnread(entry))
      .map((entry) => entry.channelId) ?? [],
  );
}

export function sameDropLine(a: DropLine | null, b: DropLine | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  if (a.kind === 'section' && b.kind === 'section') {
    return a.id === b.id && a.edge === b.edge;
  }
  if (a.kind === 'channels' && b.kind === 'channels') {
    return a.sectionId === b.sectionId;
  }
  return false;
}

/** Where the line drawn around a dragged-over section goes, if any. */
export function sectionLineEdge(
  dropLine: DropLine | null,
  sectionId: string,
): 'before' | 'after' | null {
  return dropLine?.kind === 'section' && dropLine.id === sectionId
    ? dropLine.edge
    : null;
}

/** Whether a channel dropped now would land at the end of this list. */
export function showsChannelLine(
  dropLine: DropLine | null,
  sectionId: string | null,
): boolean {
  return dropLine?.kind === 'channels' && dropLine.sectionId === sectionId;
}

export function insertionFor(
  drag: DragPayload | null,
  hoverId: string,
  sectionIds: string[],
): DropLine | null {
  if (!drag) {
    return null;
  }
  if (drag.kind === 'section') {
    if (hoverId === 'root') {
      return null;
    }
    const next = moveBefore(sectionIds, drag.id, hoverId);
    if (!next) {
      return null;
    }
    const sourceIndex = next.indexOf(drag.id);
    const targetIndex = next.indexOf(hoverId);
    return {
      kind: 'section',
      id: hoverId,
      edge: sourceIndex < targetIndex ? 'before' : 'after',
    };
  }
  const sectionId = hoverId === 'root' ? null : hoverId;
  if (drag.sectionId === sectionId) {
    return null;
  }
  return { kind: 'channels', sectionId };
}

export function allowDrop(event: DragEvent, canManage: boolean): boolean {
  if (!canManage) {
    return false;
  }
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  return true;
}

export function writeDrag(event: DragEvent, payload: DragPayload): void {
  event.stopPropagation();
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
  event.dataTransfer.setData('text/plain', payload.id);
}

export function readDrag(event: DragEvent): DragPayload | null {
  event.preventDefault();
  const raw = event.dataTransfer.getData(DRAG_MIME);
  if (!raw) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') {
    return null;
  }
  const record = parsed as {
    kind?: unknown;
    id?: unknown;
    sectionId?: unknown;
  };
  if (typeof record.id !== 'string') {
    return null;
  }
  if (record.kind === 'section') {
    return { kind: 'section', id: record.id };
  }
  if (
    record.kind === 'channel' &&
    (record.sectionId === null || typeof record.sectionId === 'string')
  ) {
    return { kind: 'channel', id: record.id, sectionId: record.sectionId };
  }
  return null;
}

export function onSectionKey(
  event: KeyboardEvent<HTMLHeadingElement>,
  sectionId: string,
  sectionIds: string[],
  reorder: (sectionIds: string[]) => void,
): void {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
    return;
  }
  event.preventDefault();
  const index = sectionIds.indexOf(sectionId);
  const neighbor =
    event.key === 'ArrowUp' ? sectionIds[index - 1] : sectionIds[index + 1];
  if (!neighbor) {
    return;
  }
  const next = moveBefore(sectionIds, sectionId, neighbor);
  if (next) {
    reorder(next);
  }
}
