import type { DragEvent, KeyboardEvent } from 'react';
import type { Channel, ChannelTree } from '../../api/channels';
import { moveBefore } from './channel-order';

const DRAG_MIME = 'application/x-guildcore-dnd';

type DragPayload =
  | { kind: 'channel'; id: string; sectionId: string | null }
  | { kind: 'section'; id: string };

export function moveTargets(
  channel: Channel,
  tree: ChannelTree,
): Array<{ id: string | null; label: string }> {
  const targets: Array<{ id: string | null; label: string }> = tree.sections
    .filter((section) => section.id !== channel.sectionId)
    .map((section) => ({ id: section.id, label: section.name }));
  if (channel.sectionId !== null) {
    targets.push({ id: null, label: 'No section' });
  }
  return targets;
}

export function countChannels(tree: ChannelTree): number {
  return (
    tree.channels.length +
    tree.sections.reduce((total, section) => total + section.channels.length, 0)
  );
}

export function allowDrop(
  event: DragEvent,
  canManage: boolean,
  target: string,
  setDropTarget: (target: string) => void,
): void {
  if (!canManage) {
    return;
  }
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  setDropTarget(target);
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
