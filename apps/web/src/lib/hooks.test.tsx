import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useVisualViewport } from './hooks';

const FULL = window.innerHeight;
const see = (height: number, scale: number) => {
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height, scale }));
  return renderHook(() => useVisualViewport()).result.current;
};

afterEach(() => vi.unstubAllGlobals());

describe('useVisualViewport', () => {
  it('sees a keyboard, and does not take zooming in for one', () => {
    expect(see(FULL, 1)).toEqual({ height: FULL, keyboardOpen: false });
    expect(see(FULL / 2, 2)).toEqual({ height: FULL, keyboardOpen: false });
    expect(see(FULL / 2, 1)).toEqual({ height: FULL / 2, keyboardOpen: true });
  });
});
