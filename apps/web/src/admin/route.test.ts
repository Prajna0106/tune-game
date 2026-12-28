import { describe, expect, it } from 'vitest';
import { pageFor } from './route';

describe('pageFor', () => {
  it.each([
    ['/admin', 'admin'],
    ['/admin/', 'admin'],
    ['/privacy', 'privacy'],
    ['/privacy/', 'privacy'],
    ['/Privacy', 'privacy'],
  ])('%s opens %s', (path, page) => expect(pageFor(path)).toBe(page));

  it.each(['/', '', '/index.html', '/administrator', '/admin/songs', '/privacy-policy', '/constructor', '/__proto__'])(
    '%s is the game',
    (path) => expect(pageFor(path)).toBe('game'),
  );
});
