import { afterEach, describe, expect, it } from 'vitest';
import { browserAddress, linkedRoom, memoryAddress } from './address';

const open = (path: string) => window.history.replaceState(null, '', path);
const shown = () => window.location.pathname + window.location.search + window.location.hash;

afterEach(() => open('/'));

describe('room code in the address bar', () => {
  it('reads the code from both kinds of invite link', () => {
    open('/?code=abc234');
    expect(browserAddress(window).code()).toBe('ABC234');
    open('/#/join/abc234');
    expect(browserAddress(window).code()).toBe('ABC234');
    open('/');
    expect(browserAddress(window).code()).toBe('');
  });

  it('changes only the code, and adds no step to the history', () => {
    open('/?fake=1&code=ABC234');
    const steps = window.history.length;
    const address = browserAddress(window);
    address.show('XYZ789');
    expect(shown()).toBe('/?fake=1&code=XYZ789');
    address.clear();
    expect(shown()).toBe('/?fake=1');
    expect(window.history.length).toBe(steps);
  });

  it('replaces a hash link, so the old code does not come back', () => {
    open('/?fake=1#/join/ABC234');
    const address = browserAddress(window);
    address.show('XYZ789');
    expect(address.code()).toBe('XYZ789');
    address.clear();
    expect(address.code()).toBe('');
    expect(shown()).toBe('/?fake=1');
  });

  it('treats a damaged link as no room', () => {
    open('/#/join/%E0%A4%A');
    expect(browserAddress(window).code()).toBe('');
    expect(linkedRoom(memoryAddress('AB'))).toBeNull();
    expect(linkedRoom(memoryAddress(''))).toBeNull();
    expect(linkedRoom(memoryAddress('ABC234'))).toBe('ABC234');
  });
});
