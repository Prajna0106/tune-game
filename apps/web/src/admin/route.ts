export type PageName = 'game' | 'admin' | 'privacy';

const PAGES: Readonly<Record<string, PageName>> = { '/admin': 'admin', '/privacy': 'privacy' };

/** Which page a path opens. Anything unknown is the game, so invite links keep working. */
export function pageFor(pathname: string): PageName {
  const path = pathname.replace(/\/+$/, '').toLowerCase();
  return Object.hasOwn(PAGES, path) ? (PAGES[path] ?? 'game') : 'game';
}
