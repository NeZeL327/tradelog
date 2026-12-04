// Lista „kafelków” do przesuwania: przytrzymaj lewy przycisk myszy, przesuń, puść.
// Mysz: cały kafelek (poza polami tekstowymi i przyciskami). Dotyk: uchwyt ⋮⋮. Klawiatura: uchwyt + strzałki.
// Krótkie kliknięcie bez ruchu działa jak zwykle (np. odhaczenie zasady).
import { useCallback, useEffect, useRef, useState } from "react";
import { GripVertical } from "lucide-react";
import { dropIndex, shiftFor } from "@/lib/sortable";

const DRAG_START_PX = 5;
const NO_DRAG = "input,textarea,select,[contenteditable],[data-nodrag]";

export default function SortableList({ items, keyOf, onMove, renderItem, className = "", label = "element" }) {
  const listRef = useRef(null);
  const pendingRef = useRef(null);
  const suppressClickRef = useRef(false);
  const [drag, setDragState] = useState(null); // { from, to, dy, step }
  const dragRef = useRef(null);
  const setDrag = useCallback((next) => {
    dragRef.current = typeof next === "function" ? next(dragRef.current) : next;
    setDragState(dragRef.current);
  }, []);

  const begin = useCallback((p, e) => {
    const nodes = [...(listRef.current?.querySelectorAll(":scope > [data-sort-i]") || [])];
    const rects = nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { top: r.top, height: r.height };
    });
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - (rects[0].top + rects[0].height)) : 0;
    p.rects = rects;
    p.active = true;
    window.getSelection?.()?.removeAllRanges?.();
    setDrag({ from: p.index, to: p.index, dy: e.clientY - p.startY, step: rects[p.index].height + gap });
  }, [setDrag]);

  useEffect(() => {
    const move = (e) => {
      const p = pendingRef.current;
      if (!p || e.pointerId !== p.pointerId) return;
      const dy = e.clientY - p.startY;
      if (!p.active) {
        if (Math.abs(dy) < DRAG_START_PX) return;
        begin(p, e);
      }
      e.preventDefault();
      const to = dropIndex(p.rects, p.index, dy);
      setDrag((d) => (d ? { ...d, dy, to } : d));
    };
    const up = (e) => {
      const p = pendingRef.current;
      if (!p || (e.pointerId != null && e.pointerId !== p.pointerId)) return;
      pendingRef.current = null;
      if (p.active) {
        suppressClickRef.current = true;
        setTimeout(() => (suppressClickRef.current = false), 0);
        const d = dragRef.current;
        setDrag(null);
        if (d && d.to !== d.from) onMove(d.from, d.to);
      }
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [begin, onMove, setDrag]);

  const onPointerDown = (e, index) => {
    if (e.button !== 0 || items.length < 2) return;
    const onHandle = !!e.target.closest?.("[data-sort-handle]");
    if (!onHandle && (e.pointerType !== "mouse" || e.target.closest?.(NO_DRAG))) return;
    if (onHandle) e.preventDefault();
    pendingRef.current = { index, startY: e.clientY, pointerId: e.pointerId, active: false };
  };

  const onKey = (e, index) => {
    if (e.key === "ArrowUp" && index > 0) {
      e.preventDefault();
      onMove(index, index - 1);
      requestAnimationFrame(() => listRef.current?.querySelector(`[data-sort-i="${index - 1}"] [data-sort-handle]`)?.focus());
    } else if (e.key === "ArrowDown" && index < items.length - 1) {
      e.preventDefault();
      onMove(index, index + 1);
      requestAnimationFrame(() => listRef.current?.querySelector(`[data-sort-i="${index + 1}"] [data-sort-handle]`)?.focus());
    }
  };

  return (
    <div
      ref={listRef}
      className={`sortl ${className}${drag ? " is-dragging" : ""}`}
      onClickCapture={(e) => {
        if (suppressClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {items.map((item, i) => {
        const dragging = drag?.from === i;
        const y = drag ? (dragging ? drag.dy : shiftFor(i, drag.from, drag.to, drag.step)) : 0;
        return (
          <div
            key={keyOf(item, i)}
            data-sort-i={i}
            className={`sorti${dragging ? " dragging" : ""}`}
            style={y ? { transform: `translateY(${y}px)` } : undefined}
            onPointerDown={(e) => onPointerDown(e, i)}
          >
            {items.length > 1 ? (
              <button
                type="button"
                className="sorth"
                data-sort-handle
                aria-label={`Przesuń: ${label} ${i + 1}. Strzałki góra/dół zmieniają kolejność.`}
                title="Przytrzymaj i przeciągnij"
                onKeyDown={(e) => onKey(e, i)}
                onClick={(e) => e.preventDefault()}
              >
                <GripVertical className="ico" />
              </button>
            ) : null}
            <div className="sortc">{renderItem(item, i)}</div>
          </div>
        );
      })}
    </div>
  );
}
