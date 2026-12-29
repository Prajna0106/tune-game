import { describe, expect, it } from 'vitest';
import { statusAfter } from './real-socket';

describe('statusAfter', () => {
  it('tells "another tab took the seat" apart from a lost or cut connection', () => {
    expect(statusAfter('io server disconnect')).toBe('replaced');
    // What a client that reads too slowly sees when the server cuts it off. socket.io connects again by itself.
    expect(statusAfter('transport close')).toBe('reconnecting');
    expect(statusAfter('ping timeout')).toBe('reconnecting');
    expect(statusAfter('io client disconnect')).toBe('disconnected');
  });
});
