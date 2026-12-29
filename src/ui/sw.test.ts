import { describe, expect, it, vi } from 'vitest';
import source from '../../public/sw.js?raw';

const ORIGIN = 'https://example.test';
const SCOPE = `${ORIGIN}/Heirloom/`;
const HTML = '<script src="/Heirloom/assets/index-abc.js"></script><link href="/elsewhere.css">';

/** Runs the worker against an in-memory cache and network. */
function worker(html = HTML) {
  const stored = new Map<string, Response>();
  const network = { online: true };
  const key = (r: string | { url: string }) => (typeof r === 'string' ? r : r.url);
  const fetch = vi.fn(async (r: string | { url: string }) => {
    if (!network.online) throw new Error('offline');
    return new Response(key(r) === SCOPE ? html : `body of ${key(r)}`);
  });
  const cache = {
    match: async (r: string) => stored.get(key(r))?.clone(),
    put: async (r: string, res: Response) => void stored.set(key(r), res),
    // Like the real Cache API: a repeated URL rejects the whole batch.
    addAll: async (urls: string[]) => {
      if (new Set(urls).size !== urls.length)
        throw new DOMException('duplicate', 'InvalidStateError');
      for (const url of urls) stored.set(url, await fetch(url));
    },
  };
  const deleted: string[] = [];
  const caches = {
    open: async () => cache,
    keys: async () => ['heirloom-old', 'someone-else', 'heirloom-shell-v1'],
    delete: async (name: string) => void deleted.push(name),
  };
  const handlers: Record<string, (event: unknown) => void> = {};
  const self = {
    location: new URL(`${SCOPE}sw.js`),
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      handlers[type] = handler;
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
  };
  new Function('self', 'caches', 'fetch', source)(self, caches, fetch);

  const lifecycle = async (type: string) => {
    let done: Promise<unknown> = Promise.resolve();
    handlers[type]?.({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  };
  const request = async (url: string, mode = 'no-cors') => {
    let response: Promise<Response> | undefined;
    handlers.fetch?.({
      request: { url, mode, method: 'GET' },
      respondWith: (p: Promise<Response>) => (response = p),
      waitUntil: () => {},
    });
    return response && (await response).text();
  };
  return { stored, network, deleted, lifecycle, request };
}

describe('service worker', () => {
  it('caches the page, its built files and the shell on install', async () => {
    const w = worker();
    await w.lifecycle('install');
    expect([...w.stored.keys()]).toEqual(
      expect.arrayContaining([SCOPE, `${SCOPE}assets/index-abc.js`, `${SCOPE}icons/icon.svg`]),
    );
    expect(w.stored.has(`${ORIGIN}/elsewhere.css`)).toBe(false);
  });

  it('installs when the page lists the same built file twice', async () => {
    const twice =
      '<link rel="modulepreload" href="/Heirloom/assets/index-abc.js">' +
      '<script src="/Heirloom/assets/index-abc.js"></script>';
    const w = worker(twice);
    await w.lifecycle('install');
    expect(w.stored.has(`${SCOPE}assets/index-abc.js`)).toBe(true);
    expect(w.stored.has(SCOPE)).toBe(true);
  });

  it('serves the app offline', async () => {
    const w = worker();
    await w.lifecycle('install');
    w.network.online = false;
    expect(await w.request(SCOPE, 'navigate')).toBe(HTML);
    expect(await w.request(`${SCOPE}index.html`, 'navigate')).toBe(HTML);
    expect(await w.request(`${SCOPE}assets/index-abc.js`)).toContain('index-abc');
  });

  it('leaves other pages and other sites alone', async () => {
    const w = worker();
    expect(await w.request(`${SCOPE}src/ui/dev.html`, 'navigate')).toBeUndefined();
    expect(await w.request(`${ORIGIN}/other/thing.js`)).toBeUndefined();
  });

  it('deletes only its own old caches', async () => {
    const w = worker();
    await w.lifecycle('activate');
    expect(w.deleted).toEqual(['heirloom-old']);
  });
});
