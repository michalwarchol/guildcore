import { useEffect, useRef, useState, type DragEvent } from 'react';
import { moveBefore } from './channel-order';
import {
  allowDrop,
  insertionFor,
  readDrag,
  sameDropLine,
  writeDrag,
  type DragPayload,
  type DropLine,
} from './ChannelSidebar.utils';

type SidebarDragOptions = {
  guildId: string;
  canManage: boolean;
  sectionIds: string[];
  moveTo: (channelId: string, sectionId: string | null) => void;
  reorder: (sectionIds: string[]) => void;
};

export type SidebarDrag = {
  dropLine: DropLine | null;
  beginDrag: (event: DragEvent, payload: DragPayload) => void;
  clearDrag: () => void;
  /** `hoverId` is a section id, or `'root'` for the unsectioned list. */
  showDropLine: (event: DragEvent, hoverId: string) => void;
  dropOnSection: (event: DragEvent, sectionId: string) => void;
  dropOnRoot: (event: DragEvent) => void;
};

/** Dragging channels between sections and sections into a new order. */
export function useSidebarDrag({
  guildId,
  canManage,
  sectionIds,
  moveTo,
  reorder,
}: SidebarDragOptions): SidebarDrag {
  // Only drag handlers read the payload, so starting a drag needs no render.
  const dragRef = useRef<DragPayload | null>(null);
  const [dropLine, setDropLine] = useState<DropLine | null>(null);

  useEffect(() => {
    dragRef.current = null;
    setDropLine(null);
  }, [guildId]);

  function clearDrag(): void {
    dragRef.current = null;
    setDropLine(null);
  }

  return {
    dropLine,
    beginDrag(event, payload) {
      dragRef.current = payload;
      writeDrag(event, payload);
    },
    clearDrag,
    showDropLine(event, hoverId) {
      if (!allowDrop(event, canManage)) {
        return;
      }
      const next = insertionFor(dragRef.current, hoverId, sectionIds);
      // dragover fires many times a second; skip renders when nothing moved.
      setDropLine((current) => (sameDropLine(current, next) ? current : next));
    },
    dropOnSection(event, sectionId) {
      clearDrag();
      const payload = readDrag(event);
      if (!canManage || !payload) {
        return;
      }
      if (payload.kind === 'section') {
        const next = moveBefore(sectionIds, payload.id, sectionId);
        if (next) {
          reorder(next);
        }
        return;
      }
      if (payload.sectionId !== sectionId) {
        moveTo(payload.id, sectionId);
      }
    },
    dropOnRoot(event) {
      clearDrag();
      const payload = readDrag(event);
      if (
        !canManage ||
        payload?.kind !== 'channel' ||
        payload.sectionId === null
      ) {
        return;
      }
      moveTo(payload.id, null);
    },
  };
}
