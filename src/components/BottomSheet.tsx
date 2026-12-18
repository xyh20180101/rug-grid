import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { GripHorizontal, X } from 'lucide-react';

interface SnapPoints {
  low: number;
  high: number;
}

function computeSnaps(): SnapPoints {
  const vh = window.innerHeight;
  // Measure the real chrome instead of guessing safe-area sizes: notched phones,
  // short phones and in-app browsers can differ by 80px or more.
  const topbar = document.querySelector('.topbar')?.getBoundingClientRect().height ?? 56;
  const toolbar = document.querySelector('.mobile-toolbar')?.getBoundingClientRect().height ?? 70;
  const available = Math.max(250, Math.round(vh - topbar - toolbar - 10));
  const preferredLow = Math.max(250, Math.min(452, Math.round(vh * 0.48)));
  const low = Math.min(preferredLow, Math.max(220, available - 84));
  const high = Math.max(low + 84, available);
  return { low, high };
}

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow: string;
  children: ReactNode;
  closeLabel?: string;
}

/**
 * Two-stop draggable sheet. It sits above the bottom toolbar so switching panels always
 * remains one tap away, and opens at the low stop so the canvas stays visible.
 */
export function BottomSheet({ open, onClose, title, eyebrow, children, closeLabel = '关闭面板' }: BottomSheetProps) {
  const [snaps, setSnaps] = useState<SnapPoints>(() => computeSnaps());
  const [snap, setSnap] = useState<'low' | 'high'>('low');
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const dragRef = useRef<{ startY: number; startHeight: number; pointerId: number } | null>(null);
  const currentHeightRef = useRef(snaps.low);

  useEffect(() => {
    const onResize = () => {
      const next = computeSnaps();
      setSnaps(next);
      setDragHeight(null);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (open) setSnap('low');
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const currentHeight = dragHeight ?? snaps[snap];
  currentHeightRef.current = currentHeight;

  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    event.preventDefault();
    dragRef.current = {
      startY: event.clientY,
      startHeight: currentHeightRef.current,
      pointerId: event.pointerId,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const next = Math.min(snaps.high, Math.max(snaps.low - 20, drag.startHeight + (drag.startY - event.clientY)));
    setDragHeight(next);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    const lastHeight = currentHeightRef.current;
    const midpoint = (snaps.low + snaps.high) / 2;
    setSnap(lastHeight >= midpoint ? 'high' : 'low');
    setDragHeight(null);
  };

  const toggleSnap = useCallback(() => {
    setDragHeight(null);
    setSnap((s) => (s === 'low' ? 'high' : 'low'));
  }, []);

  if (!open) return null;
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="收起面板，回到画布" onClick={onClose} />
      <section
        id="mobile-editor-sheet"
        className={`bottom-sheet ${dragHeight !== null ? 'is-dragging' : ''}`}
        style={{ height: currentHeight }}
        role="dialog"
        aria-label={`${eyebrow}：${title}`}
      >
        <div
          className="bottom-sheet__grab"
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={toggleSnap}
          role="slider"
          tabIndex={0}
          aria-label="拖动调整面板高度"
          aria-valuemin={snaps.low}
          aria-valuemax={snaps.high}
          aria-valuenow={Math.round(currentHeight)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              setDragHeight(null);
              setSnap('high');
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              setDragHeight(null);
              setSnap('low');
            }
          }}
        >
          <GripHorizontal size={22} aria-hidden="true" />
        </div>
        <header className="bottom-sheet__head">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2>{title}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={closeLabel}>
            <X size={19} />
          </button>
        </header>
        <div className="bottom-sheet__body">{children}</div>
      </section>
    </>
  );
}
