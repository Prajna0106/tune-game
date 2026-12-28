import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@tune/shared';
import { randomInt } from 'node:crypto';
import type { Room, RoomRegistry } from './model';

export function createRegistry(): RoomRegistry {
  const rooms = new Map<string, Room>();
  return {
    get: (code) => rooms.get(code),
    add: (room) => {
      rooms.set(room.code, room);
    },
    remove: (code) => {
      rooms.delete(code);
    },
    size: () => rooms.size,
    all: () => [...rooms.values()],
    generateCode() {
      for (;;) {
        let code = '';
        for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
        if (!rooms.has(code)) return code;
      }
    },
  };
}
