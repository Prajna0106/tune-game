import { describe, expect, it } from 'vitest';
import {
  ChatSendSchema,
  DEFAULT_SETTINGS,
  PartialSettingsSchema,
  RoomCodeSchema,
  RoomJoinSchema,
  SettingsSchema,
  clientEventSchemas,
} from './index';

describe('contract', () => {
  it('default settings satisfy the settings schema', () => {
    expect(SettingsSchema.safeParse(DEFAULT_SETTINGS).success).toBe(true);
  });
  it('rejects unknown or invalid settings', () => {
    expect(PartialSettingsSchema.safeParse({ songCount: 7 }).success).toBe(false);
    expect(PartialSettingsSchema.safeParse({ nope: 1 }).success).toBe(false);
    expect(PartialSettingsSchema.safeParse({ roundTimeMs: 20_000 }).success).toBe(true);
  });
  it('room codes are normalised and checked', () => {
    expect(RoomCodeSchema.parse(' abc234 ')).toBe('ABC234');
    expect(RoomCodeSchema.safeParse('ABC01I').success).toBe(false);
  });
  it('join payload needs a valid name', () => {
    expect(RoomJoinSchema.safeParse({ code: 'ABC234', name: '', avatar: 0 }).success).toBe(false);
    expect(RoomJoinSchema.safeParse({ code: 'ABC234', name: 'Asha', avatar: 0 }).success).toBe(true);
  });
  it('has a schema for every client event', () => {
    expect(Object.keys(clientEventSchemas)).toHaveLength(16);
    expect(ChatSendSchema.safeParse({ text: 'hi' }).success).toBe(true);
  });
});
