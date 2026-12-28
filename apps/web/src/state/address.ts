import { RoomCodeSchema } from '@tune/shared';

/** The room code in the address bar. An invite link opens the game with it, and a refresh comes back to it. */
export type RoomAddress = {
  /** The room code in the link, or '' when there is none. */
  code(): string;
  /** Puts this room's link in the address bar. */
  show(code: string): void;
  clear(): void;
};

const CODE_PARAM = 'code';
const JOIN_HASH = /^#\/join\/([^/?#]+)/;

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return '';
  }
}

/** Room code from an invite link: ?code=ABC234 or #/join/ABC234. */
export function codeFromLocation(search: string, hash: string): string {
  const fromQuery = new URLSearchParams(search).get(CODE_PARAM);
  const found = fromQuery || decoded(JOIN_HASH.exec(hash)?.[1] ?? '');
  return found.trim().toUpperCase();
}

/** The code when it could be a real room, else null. A damaged link must not cost anyone their seat. */
export function linkedRoom(address: RoomAddress): string | null {
  const checked = RoomCodeSchema.safeParse(address.code());
  return checked.success ? checked.data : null;
}

/** Changes only the code. Other values in the address, such as fake=1, stay. Never adds a step to the history. */
export function browserAddress(win: Pick<Window, 'location' | 'history'>): RoomAddress {
  const write = (code: string | null) => {
    const url = new URL(win.location.href);
    if (code) url.searchParams.set(CODE_PARAM, code);
    else url.searchParams.delete(CODE_PARAM);
    if (JOIN_HASH.test(url.hash)) url.hash = '';
    if (url.href !== win.location.href) win.history.replaceState(win.history.state, '', url);
  };
  return {
    code: () => codeFromLocation(win.location.search, win.location.hash),
    show: write,
    clear: () => write(null),
  };
}

export function memoryAddress(initial = ''): RoomAddress {
  let current = initial;
  return {
    code: () => current,
    show: (code) => {
      current = code;
    },
    clear: () => {
      current = '';
    },
  };
}
