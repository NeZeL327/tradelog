// Wspólne animacje strony "Dzień" (framer-motion). Tylko wygląd — nic tu nie liczy danych.
// TEMPO: wszystkie stałe czasu są w MOTION_TIMING poniżej (sekundy). Odpowiedniki dla animacji CSS
// (paski, kropki osi, mapa postępu, "teraz") są w day.css w bloku `.dz{--dz-…}` (sekcja "animacje").
// Całość mnoży też ustawienie trybu animacji aplikacji (motionScale: full 1.3 / subtle 1 / off 0).
import { useEffect, useMemo, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import { motionScale } from "@/lib/motion";

export const MOTION_TIMING = {
  enter: 0.45, // wejście kafelka / panelu
  stagger: 0.06, // odstęp między kolejnymi kafelkami
  countUp: 0.8, // odliczanie liczb
  ring: 0.9, // łuk dyscypliny
  stepHighlight: 0.35, // przesunięcie podświetlenia aktywnego kroku
};
export const MOTION_EASE = [0.22, 1, 0.36, 1];

/** Mnożnik czasu (0 = bez animacji): systemowe "ogranicz ruch" + tryb animacji z ustawień. */
export function useMotionScale() {
  const reduce = useReducedMotion();
  // Odczyt raz przy montowaniu — zmiana trybu działa od następnego wejścia na stronę.
  const scale = useMemo(() => motionScale(), []);
  return reduce ? 0 : scale;
}

// Na telefonie / dotyku bez rozmycia (filter: blur jest kosztowny przy dużych panelach).
const noBlur = () => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 760px), (pointer: coarse)").matches;

/** Warianty: pojedynczy element wchodzi (opacity, y 12px, blur 6px → 0). */
export function enterVariants(scale = 1, { stagger = false } = {}) {
  // Kontener z dziećmi bez własnego rozmycia — dzieci rozmywają się same (bez podwójnego filtra).
  const blur = !stagger && !noBlur();
  return {
    hidden: { opacity: 0, y: 12, ...(blur ? { filter: "blur(6px)" } : null) },
    show: {
      opacity: 1,
      y: 0,
      ...(blur ? { filter: "blur(0px)" } : null),
      transition: {
        duration: MOTION_TIMING.enter * scale,
        ease: MOTION_EASE,
        ...(stagger ? { staggerChildren: MOTION_TIMING.stagger * scale, delayChildren: 0.08 * scale } : null),
      },
      // Po wejściu bez filter/transform — nie tworzą wtedy nowego kontekstu dla dzieci.
      transitionEnd: blur ? { filter: "none" } : undefined,
    },
  };
}

/** Warianty kontenera: tylko kolejkuje dzieci (staggerChildren). */
export function staggerVariants(scale = 1, delay = 0) {
  return {
    hidden: {},
    show: { transition: { staggerChildren: MOTION_TIMING.stagger * scale, delayChildren: delay * scale } },
  };
}

/** Hook: warianty wejścia + kontenera dla danego komponentu (stałe między renderami). */
export function useEnterMotion() {
  const scale = useMotionScale();
  return useMemo(
    () => ({
      on: scale > 0,
      scale,
      item: enterVariants(scale),
      itemGroup: enterVariants(scale, { stagger: true }),
      group: staggerVariants(scale),
    }),
    [scale],
  );
}

const defaultFormat = (v) => String(Math.round(v));

/**
 * Liczba "dobiega" od 0 (pierwszy render) lub od poprzedniej wartości do `value`.
 * Wyświetla przez ten sam `format`, którego komponent używał wcześniej — ostatnia klatka
 * to zawsze format(value). Nic nie przelicza.
 */
export function CountUp({ value, format = defaultFormat, decimals, duration = MOTION_TIMING.countUp, as: Tag = "span" }) {
  const scale = useMotionScale();
  const animated = scale > 0 && Number.isFinite(value);
  const [shown, setShown] = useState(() => (animated ? 0 : value));
  const [phase, setPhase] = useState(animated ? "roll" : "idle");
  const [flash, setFlash] = useState({ key: 0, trend: "" });
  const fromRef = useRef(animated ? 0 : value);
  const prevValueRef = useRef(value);

  useEffect(() => {
    // Późniejsza zmiana wartości (nie pierwsze wejście): błysk w kolorze kierunku zmiany.
    const prev = prevValueRef.current;
    if (Number.isFinite(prev) && Number.isFinite(value) && prev !== value) {
      setFlash((f) => ({ key: f.key + 1, trend: value > prev ? "up" : "down" }));
    }
    prevValueRef.current = value;
    if (!animated || fromRef.current === value) {
      fromRef.current = value;
      setShown(value);
      setPhase((p) => (p === "roll" ? "done" : p));
      return undefined;
    }
    setPhase("roll");
    const controls = animate(Number.isFinite(fromRef.current) ? fromRef.current : 0, value, {
      duration: duration * scale,
      ease: MOTION_EASE,
      onUpdate: (v) => {
        fromRef.current = v;
        setShown(v);
      },
      onComplete: () => {
        fromRef.current = value;
        setShown(value);
        setPhase("done");
      },
    });
    return () => controls.stop();
  }, [value, animated, duration, scale]);

  const current = shown === value || !Number.isFinite(shown) ? value : decimals != null ? Number(shown.toFixed(decimals)) : shown;
  // Liczba "ląduje": w trakcie odliczania lekko rozmyta, na końcu wskakuje na miejsce (CSS .motion-num).
  if (phase === "idle" && !flash.key) return format(current);
  return (
    <Tag key={flash.key} className="motion-num" data-phase={phase} data-trend={flash.trend || undefined}>
      {format(current)}
    </Tag>
  );
}
