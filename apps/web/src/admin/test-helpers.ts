import { vi } from 'vitest';
import type { AdminSong, Report } from '@tune/shared';

export const API = 'http://localhost:3001/admin/api';

export function makeSong(over: Partial<AdminSong> = {}): AdminSong {
  return {
    id: 'song_1',
    title: 'Paper Moon',
    aliases: ['Papermoon'],
    artists: ['The Tones'],
    language: 'English',
    year: 2004,
    packs: ['english'],
    source: 'sources/song_1.wav',
    clipStart: 12,
    clipKey: 'k'.repeat(32),
    artworkUrl: null,
    youtubeId: null,
    disabled: false,
    rights: { holder: 'Example Records', reference: 'LIC-1' },
    hasClip: true,
    expired: false,
    ...over,
  };
}

export function makeReport(over: Partial<Report> = {}): Report {
  return {
    id: 'r1',
    at: Date.UTC(2026, 11, 1, 12),
    roomCode: 'ABC234',
    resolved: false,
    subject: 'Paper Moon',
    kind: 'song',
    reason: 'rights',
    songId: 'song_1',
    ...over,
  } as Report;
}

export type Call = { method: string; path: string; headers: Record<string, string>; body: unknown };
type Reply = { status?: number; json?: unknown; blob?: Blob } | Error;
type Handler = Reply | ((call: Call) => Reply | Promise<Reply>);

/** A fetch that answers from a table of "METHOD /path" and remembers what was sent. */
export function mockServer(routes: Record<string, Handler>) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const call: Call = {
      method: init.method ?? 'GET',
      path: url.replace(API, ''),
      headers: { ...(init.headers as Record<string, string>) },
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : init.body,
    };
    calls.push(call);
    const handler = routes[`${call.method} ${call.path}`];
    if (!handler) throw new Error(`no route for ${call.method} ${call.path}`);
    const reply = typeof handler === 'function' ? await handler(call) : handler;
    if (reply instanceof Error) throw reply;
    if (reply.blob) return { ok: true, status: 200, blob: async () => reply.blob } as Response;
    const status = reply.status ?? 200;
    return new Response(reply.json === undefined ? null : JSON.stringify(reply.json), { status });
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    routes,
    sent: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path),
  };
}

export const failure = (status: number, error: string, message = 'server text') => ({ status, json: { error, message } });
