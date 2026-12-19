import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTiles } from '../composables/useTiles';

// Abnormal cases end to end: a deformed /exec payload goes through
// fetch -> normalizeItems -> sortItems. One bad row must not fail the
// whole load, and deformed field types must arrive at the tiles in
// their normalized shape.
const jsonResponse = (data) => ({
  json: vi.fn().mockResolvedValue(data)
});

describe('useTiles abnormal payloads', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps valid rows when the payload contains a null entry', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse([null, { id: 1, title: 'A', completed: false }])
    );
    const tiles = useTiles(() => ({}), () => {});

    await tiles.loadTiles();

    expect(tiles.error.value).toBe('');
    expect(tiles.totalCount.value).toBe(1);
    expect(tiles.filteredTiles.value[0].title).toBe('A');
  });

  it('loads an empty list for a non-array payload without an error', async () => {
    fetch.mockResolvedValueOnce(jsonResponse({ items: [] }));
    const tiles = useTiles(() => ({}), () => {});

    await tiles.loadTiles();

    expect(tiles.error.value).toBe('');
    expect(tiles.totalCount.value).toBe(0);
  });

  it('exposes a string completion flag as boolean false on the tile', async () => {
    fetch.mockResolvedValueOnce(
      jsonResponse([{ id: 1, title: 'A', completed: 'true', completed_at: '2024-01-01' }])
    );
    const tiles = useTiles(() => ({}), () => {});

    await tiles.loadTiles();

    expect(tiles.filteredTiles.value[0].completed).toBe(false);
    expect(tiles.completedCount.value).toBe(0);
  });

  it('exposes a numeric title as a string on the tile', async () => {
    fetch.mockResolvedValueOnce(jsonResponse([{ id: 1, title: 42 }]));
    const tiles = useTiles(() => ({}), () => {});

    await tiles.loadTiles();

    expect(tiles.filteredTiles.value[0].title).toBe('42');
  });
  it('drops a load that finishes after the credentials changed', async () => {
    let auth = { sessionToken: 'a', shareToken: '' };
    let resolveFetch;
    fetch.mockReturnValueOnce(new Promise((resolve) => { resolveFetch = resolve; }));
    const onAuthError = vi.fn();
    const tiles = useTiles(() => auth, onAuthError);

    const loading = tiles.loadTiles();
    auth = { sessionToken: '', shareToken: '' };
    resolveFetch(jsonResponse([{ id: 1, title: 'A' }]));
    await loading;

    expect(tiles.totalCount.value).toBe(0);
    expect(tiles.loading.value).toBe(false);
  });

  it('ignores an auth error from a load whose credentials were replaced', async () => {
    let auth = { sessionToken: '', shareToken: 'old' };
    let resolveFetch;
    fetch.mockReturnValueOnce(new Promise((resolve) => { resolveFetch = resolve; }));
    const onAuthError = vi.fn();
    const tiles = useTiles(() => auth, onAuthError);

    const loading = tiles.loadTiles();
    auth = { sessionToken: '', shareToken: 'new' };
    resolveFetch(jsonResponse({ error: { code: 401, message: 'expired' } }));
    await loading;

    expect(onAuthError).not.toHaveBeenCalled();
    expect(tiles.error.value).toBe('');
  });

  it('lets only the latest of two loads commit', async () => {
    let resolveFirst;
    fetch
      .mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(jsonResponse([{ id: 2, title: 'B' }]));
    const tiles = useTiles(() => ({}), () => {});

    const first = tiles.loadTiles();
    await tiles.loadTiles();
    expect(tiles.loading.value).toBe(false);
    resolveFirst(jsonResponse([{ id: 1, title: 'A' }]));
    await first;

    expect(tiles.filteredTiles.value.map((item) => item.title)).toEqual(['B']);
    expect(tiles.loading.value).toBe(false);
  });
});
