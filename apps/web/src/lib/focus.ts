import { useEffect, useRef, type MouseEvent } from 'react';

/**
 * For buttons used during a round. A click or tap does not take focus from the guess box,
 * so the player can go on typing and a phone keyboard stays open. Tab still reaches the button.
 */
export function keepGuessFocus(e: MouseEvent): void {
  e.preventDefault();
}

/** Spread on something whose mouse use must not keep the focus, such as a volume slider. */
export const RETURNS_FOCUS = { 'data-returns-focus': '' } as const;

const CONTROL = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';

/** Nothing the player could be using has the focus. A heading or a scrolling list does not count. */
function focusIsFree(): boolean {
  const el = document.activeElement;
  return el === null || !el.matches(CONTROL);
}

/** Focus that is on nothing, for example because its button is gone. */
function focusIsNowhere(): boolean {
  return document.activeElement === null || document.activeElement === document.body;
}

/**
 * Desktop: keeps a text box ready through the round. A click beside it, or on a control marked with
 * RETURNS_FOCUS, gives the focus back, and typing goes to the box when nothing else has the focus.
 * Someone who moved to another control with the keyboard is left alone.
 */
export function useReadyBox(active: boolean, focus: () => void): void {
  const latest = useRef(focus);
  latest.current = focus;
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      clearTimeout(timer);
      // After the click itself, so that a slider or a check box has done its work.
      timer = setTimeout(() => {
        const used = document.activeElement?.closest('[data-returns-focus]');
        const selecting = document.getSelection()?.isCollapsed === false;
        if (used || (focusIsFree() && !selecting)) latest.current();
      });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const types = e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey;
      // The letter itself still arrives: focus moves before the browser types it.
      if (types && focusIsFree()) latest.current();
    };
    document.addEventListener('pointerup', onPointerUp);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [active]);
}

/**
 * Moves the focus to the heading when a new screen opens, or when the control that had it is gone.
 * Without this it falls to the top of the page, and a screen reader says nothing.
 */
export function useHeadingFocus(screen: string): void {
  const lastFocused = useRef<Element | null>(null);
  const shown = useRef(screen);
  useEffect(() => {
    const remember = (e: FocusEvent) => {
      lastFocused.current = e.target instanceof Element ? e.target : null;
    };
    document.addEventListener('focusin', remember);
    return () => document.removeEventListener('focusin', remember);
  }, []);
  useEffect(() => {
    const isNew = shown.current !== screen;
    shown.current = screen;
    const lost = lastFocused.current !== null && !lastFocused.current.isConnected;
    if (lost) lastFocused.current = null;
    if (!(isNew || lost) || !focusIsNowhere()) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: !isNew });
  });
}
