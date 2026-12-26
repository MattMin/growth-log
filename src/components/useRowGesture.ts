import { useEffect, useRef, type PointerEvent } from 'react';

// Keep the screen edges free for browser navigation. Native pan-y cancels the pointer.
export function useRowGesture(hold: () => void, swipe?: (open: boolean) => void) {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const handled = useRef(false);
  const listeners = useRef<AbortController | null>(null);
  function stop() {
    clearTimeout(timer.current);
    listeners.current?.abort();
    listeners.current = null;
    start.current = null;
  }
  useEffect(() => stop, []);
  const handlers = {
    onPointerDownCapture(event: PointerEvent) {
      stop();
      handled.current = !event.isPrimary;
      const { clientX: x, clientY: y } = event;
      if (!event.isPrimary || event.button || x < 26 || x > window.innerWidth - 26) return;
      start.current = { x, y };
      const controller = new AbortController();
      listeners.current = controller;
      const { signal } = controller;
      window.addEventListener('pointerdown', () => {
        handled.current = true;
        stop();
      }, { capture: true, signal });
      window.addEventListener('blur', stop, { signal });
      timer.current = window.setTimeout(() => {
        handled.current = true;
        stop();
        hold();
      }, 480);
    },
    onPointerMoveCapture(event: PointerEvent) {
      if (!start.current) return;
      const dx = event.clientX - start.current.x;
      const dy = event.clientY - start.current.y;
      if (Math.hypot(dx, dy) < 9) return;
      clearTimeout(timer.current);
      if (Math.abs(dy) > Math.abs(dx)) return stop();
      if (swipe && Math.abs(dx) > 42) {
        handled.current = true;
        stop();
        swipe(dx < 0);
      }
    },
    onPointerUpCapture: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onLostPointerCapture: stop,
    onContextMenu: (event: React.MouseEvent) => event.preventDefault(),
    onKeyDownCapture: () => { handled.current = false; },
  };
  return { handlers, tap: (fn: () => void) => { if (!handled.current) fn(); } };
}
