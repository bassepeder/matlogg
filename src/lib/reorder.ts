import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

const GAP = 8; // must match .meal-list

export function moved<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

// Drag a row by its handle, or move it with the arrow keys.
export function useReorder(count: number, onMove: (from: number, to: number) => Promise<unknown>) {
  const [drag, setDrag] = useState<{ from: number; dy: number; step: number } | null>(null);
  const start = useRef(0);

  async function move(from: number, to: number) {
    if (to >= 0 && to < count && to !== from) await onMove(from, to);
  }

  const dropIndex = (d: { from: number; dy: number; step: number }) =>
    Math.max(0, Math.min(count - 1, d.from + Math.round(d.dy / d.step)));

  function shift(i: number): number {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    const to = dropIndex(drag);
    if (drag.from < to && i > drag.from && i <= to) return -drag.step;
    if (drag.from > to && i < drag.from && i >= to) return drag.step;
    return 0;
  }

  return {
    sorting: !!drag,
    row: (i: number) => ({
      className: drag?.from === i ? 'dragging' : undefined,
      style: drag ? { transform: `translateY(${shift(i)}px)` } : undefined,
    }),
    grip: (i: number) => ({
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const row = e.currentTarget.closest('li');
        if (!row) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = e.clientY;
        setDrag({ from: i, dy: 0, step: row.getBoundingClientRect().height + GAP });
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        if (drag) setDrag({ ...drag, dy: e.clientY - start.current });
      },
      async onPointerUp() {
        if (!drag) return;
        // Released first, the row jumps back for a frame.
        await move(drag.from, dropIndex(drag));
        setDrag(null);
      },
      onPointerCancel: () => setDrag(null),
      onKeyDown(e: KeyboardEvent<HTMLElement>) {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        void move(i, i + (e.key === 'ArrowUp' ? -1 : 1));
      },
    }),
  };
}
