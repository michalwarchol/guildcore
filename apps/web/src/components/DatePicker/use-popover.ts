import { useEffect, useRef, useState, type RefObject } from 'react';

export type Popover = {
  open: boolean;
  /** Changes on every show(), so content keyed by it starts over. */
  showCount: number;
  show: () => void;
  hide: () => void;
  rootRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
};

/**
 * Open state for a popover under `rootRef`: a pointer outside the root closes
 * it, and closing hands focus back to `triggerRef`.
 */
export function usePopover(): Popover {
  const [open, setOpen] = useState(false);
  const [showCount, setShowCount] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: PointerEvent): void {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    if (wasOpen.current && !open) {
      triggerRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  return {
    open,
    showCount,
    show: () => {
      setShowCount((count) => count + 1);
      setOpen(true);
    },
    hide: () => setOpen(false),
    rootRef,
    triggerRef,
  };
}
