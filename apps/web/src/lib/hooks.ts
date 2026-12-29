import { useEffect, useRef, useState, type RefObject } from 'react';
import { CLOCK_TICK_MS, KEYBOARD_OPEN_RATIO } from '../config';
import { useAudio } from '../state/GameProvider';

/** Server time in ms, refreshed on a short tick. */
export function useServerNow(active = true): number {
  const audio = useAudio();
  const [now, setNow] = useState(() => audio.serverNow());
  useEffect(() => {
    if (!active) return;
    setNow(audio.serverNow());
    const id = setInterval(() => setNow(audio.serverNow()), CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, [audio, active]);
  return now;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** Height of the visible area, so the guess box stays above the on-screen keyboard. */
export function useVisualViewport(): { height: number | null; keyboardOpen: boolean } {
  const [state, setState] = useState<{ height: number | null; keyboardOpen: boolean }>({
    height: null,
    keyboardOpen: false,
  });
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      // Zooming in shows less of the page, but takes no space from it. Only a keyboard does.
      const height = vv.height * vv.scale;
      setState({ height, keyboardOpen: height < window.innerHeight * KEYBOARD_OPEN_RATIO });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return state;
}

/** Writes audio progress (0..1) to a CSS variable every frame without re-rendering. */
export function useProgressVar(active: boolean): RefObject<HTMLDivElement | null> {
  const audio = useAudio();
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!active) {
      el.style.setProperty('--p', '0');
      return;
    }
    let raf = 0;
    const loop = () => {
      el.style.setProperty('--p', String(audio.progress()));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [audio, active]);
  return ref;
}
