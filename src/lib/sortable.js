// Przesuwanie elementów listy (przeciąganie kafelków) — czyste funkcje.

/** Lista z elementem przeniesionym z indeksu from na indeks to. */
export function moveItem(list, from, to) {
  const arr = Array.isArray(list) ? [...list] : [];
  if (from === to || from < 0 || from >= arr.length) return arr;
  const target = Math.max(0, Math.min(arr.length - 1, to));
  const [item] = arr.splice(from, 1);
  arr.splice(target, 0, item);
  return arr;
}

/**
 * Docelowy indeks przeciąganego elementu: środek elementu (po przesunięciu o dy) względem środków pozostałych.
 * rects: [{ top, height }] w kolejności listy.
 */
export function dropIndex(rects, from, dy) {
  if (!rects?.length || from < 0 || from >= rects.length) return from;
  const center = rects[from].top + rects[from].height / 2 + dy;
  let to = from;
  for (let i = 0; i < rects.length; i++) {
    if (i === from) continue;
    const mid = rects[i].top + rects[i].height / 2;
    if (i < from && center < mid) to = Math.min(to, i);
    if (i > from && center > mid) to = Math.max(to, i);
  }
  return to;
}

/** Przesunięcie (px) elementu i podczas przeciągania from → to o wysokość step. */
export function shiftFor(i, from, to, step) {
  if (i === from) return 0;
  if (from < to && i > from && i <= to) return -step;
  if (from > to && i >= to && i < from) return step;
  return 0;
}
