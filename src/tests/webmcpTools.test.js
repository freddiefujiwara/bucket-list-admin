import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { ref } from 'vue';
import { createBucketListTools } from '../webmcpTools';
import { normalizeItems } from '../utils/normalizeItems';
import { sortItems } from '../utils/sortItems';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    fetchItems: vi.fn(),
    postAction: vi.fn(),
    revokeSession: vi.fn().mockResolvedValue({})
  };
});

const { fetchItems, postAction } = await import('../services/api');

const raw = [
  { id: 1, category: 'Travel', target_age: 40, title: 'See the aurora', note: 'Norway in winter', next_action: 'Book flights', status: 'in_progress', image_url: 'https://example.com/a.jpg' },
  { id: 2, category: 'Food', target_age: 50, title: 'Eat in Lyon', note: 'x'.repeat(2500), image_url: 'data:image/png;base64,AAAA' },
  { id: 3, category: 'Travel', target_age: 'Kids', title: 'Visit Kyoto', completed: true, completed_at: '2023-10-26T15:00:00.000Z' },
  { id: 4, category: '', target_age: null, title: 'Learn piano' }
];

const makeState = (overrides = {}) => ({
  isAuthenticated: ref(true),
  loading: ref(false),
  error: ref(''),
  tiles: ref(sortItems(normalizeItems(raw))),
  ...overrides
});

const toolMap = (state) =>
  Object.fromEntries(createBucketListTools(state).map((tool) => [tool.name, tool]));

describe('bucket list WebMCP tools', () => {
  afterEach(() => {
    delete document.modelContext;
    localStorage.clear();
  });

  it('defines read-only tools with schemas', () => {
    const list = createBucketListTools(makeState());
    expect(list.map((tool) => tool.name)).toEqual([
      'get_bucket_list_summary',
      'list_bucket_list_items',
      'get_bucket_list_item'
    ]);
    list.forEach((tool) => {
      expect(tool.annotations.readOnlyHint).toBe(true);
      expect(tool.inputSchema.type).toBe('object');
      expect(typeof tool.description).toBe('string');
    });
  });

  it('returns an error instead of data when signed out, loading or failed', async () => {
    const cases = [
      [{ isAuthenticated: ref(false) }, /Not signed in/],
      [{ loading: ref(true) }, /still loading/],
      [{ error: ref('boom') }, /could not be loaded: boom/]
    ];
    for (const [overrides, message] of cases) {
      const tools = toolMap(makeState(overrides));
      for (const tool of Object.values(tools)) {
        expect((await tool.execute({ id: '1' })).error).toMatch(message);
      }
    }
  });

  it('summarizes counts', async () => {
    const result = await toolMap(makeState()).get_bucket_list_summary.execute();
    expect(result).toEqual({
      total: 4,
      completed: 1,
      in_progress: 1,
      not_completed: 3,
      categories: expect.arrayContaining([
        { name: 'Travel', count: 2 },
        { name: 'Food', count: 1 }
      ]),
      target_ages: expect.arrayContaining([
        { age: 40, count: 1 },
        { age: 50, count: 1 },
        { age: 'Kids', count: 1 }
      ])
    });
    expect(result.categories).toHaveLength(2);
    expect(result.target_ages).toHaveLength(3);
  });

  it('lists items with filters and paging', async () => {
    const { list_bucket_list_items: list } = toolMap(makeState());
    const all = await list.execute();
    expect(all.total_matches).toBe(4);
    expect(all.items.map((item) => item.id)).toEqual([1, 2, 4, 3]);
    expect(all.items[0]).toEqual({
      id: 1,
      title: 'See the aurora',
      category: 'Travel',
      target_age: 40,
      status: 'in_progress',
      completed_at: null,
      next_action: 'Book flights'
    });

    expect((await list.execute({ category: 'Travel' })).total_matches).toBe(2);
    expect((await list.execute({ target_age: 40 })).items[0].id).toBe(1);
    expect((await list.execute({ target_age: 'Kids' })).items[0].id).toBe(3);
    expect((await list.execute({ target_age: '' })).total_matches).toBe(4);
    expect((await list.execute({ status: 'completed' })).items.map((i) => i.id)).toEqual([3]);
    expect((await list.execute({ status: 'uncompleted' })).total_matches).toBe(3);
    expect((await list.execute({ status: 'in_progress' })).items.map((i) => i.id)).toEqual([1]);
    expect((await list.execute({ status: 'bogus' })).total_matches).toBe(4);
    expect((await list.execute({ query: ' NORWAY ' })).items.map((i) => i.id)).toEqual([1]);
    expect((await list.execute({ query: 'flights' })).items.map((i) => i.id)).toEqual([1]);
    expect((await list.execute({ query: 42 })).total_matches).toBe(4);

    const page = await list.execute({ limit: 2, offset: 1 });
    expect(page).toMatchObject({ total_matches: 4, offset: 1, returned: 2 });
    expect(page.items.map((i) => i.id)).toEqual([2, 4]);
    expect((await list.execute({ limit: 500 })).returned).toBe(4);
    expect((await list.execute({ limit: 0 })).returned).toBe(1);
    expect((await list.execute({ limit: 'x', offset: -3 })).offset).toBe(0);
  });

  it('gets one item with trimmed text and only linked images', async () => {
    const { get_bucket_list_item: get } = toolMap(makeState());
    const first = await get.execute({ id: '1' });
    expect(first).toMatchObject({
      id: 1,
      note: 'Norway in winter',
      next_action: 'Book flights',
      progress: '',
      has_image: true,
      image_url: 'https://example.com/a.jpg'
    });
    const second = await get.execute({ id: 2 });
    expect(second.note).toHaveLength(2001);
    expect(second.note.endsWith('…')).toBe(true);
    expect(second).toMatchObject({ has_image: true, image_url: null });
    expect(await get.execute({ id: '4' })).toMatchObject({ has_image: false, image_url: null });
    expect((await get.execute({ id: '99' })).error).toMatch(/No item with id 99/);
    expect((await get.execute()).error).toMatch(/No item/);
  });

  it('is registered by the app on mount and removed on unmount', async () => {
    const registered = [];
    document.modelContext = {
      registerTool: (tool, { signal }) => registered.push({ tool, signal })
    };
    localStorage.setItem('bucket-list:session-token', 'owner-token');
    fetchItems.mockResolvedValue(raw);
    const { default: App } = await import('../App.vue');
    const wrapper = mount(App);
    await flushPromises();
    expect(registered.map((entry) => entry.tool.name)).toEqual([
      'get_bucket_list_summary',
      'list_bucket_list_items',
      'get_bucket_list_item',
      'add_bucket_list_item',
      'update_bucket_list_item',
      'delete_bucket_list_item'
    ]);
    const summary = await registered[0].tool.execute();
    expect(summary.total).toBe(4);
    wrapper.unmount();
    expect(registered[0].signal.aborted).toBe(true);
  });

  it('mounts and unmounts quietly without WebMCP', async () => {
    fetchItems.mockResolvedValue([]);
    const { default: App } = await import('../App.vue');
    const wrapper = mount(App);
    await flushPromises();
    expect(() => wrapper.unmount()).not.toThrow();
  });
  it('writes as the page session and stops after sign-out (App wiring)', async () => {
    const registered = {};
    document.modelContext = {
      registerTool: (tool) => { registered[tool.name] = tool; }
    };
    localStorage.setItem('bucket-list:session-token', 'owner-token');
    fetchItems.mockReset().mockResolvedValue(raw);
    postAction.mockReset().mockResolvedValue({ id: 9 });
    const { default: App } = await import('../App.vue');
    const wrapper = mount(App);
    await flushPromises();

    const added = await registered.add_bucket_list_item.execute({ title: 'Swim' });
    expect(added.ok).toBe(true);
    expect(postAction).toHaveBeenCalledWith(
      { sessionToken: 'owner-token', shareToken: '' }, 'add_item', expect.any(Object)
    );
    await flushPromises();
    expect(fetchItems).toHaveBeenCalledTimes(2);

    // Signed out while the request was out: nothing is returned or reloaded.
    let resolve;
    postAction.mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    const call = registered.delete_bucket_list_item.execute({ id: '1', confirm: true });
    await Promise.resolve();
    await wrapper.find('button[title="サインアウト"]').trigger('click');
    resolve({});
    expect((await call).error).toMatch(/session changed or ended/);
    await flushPromises();
    expect(fetchItems).toHaveBeenCalledTimes(2);
    expect((await registered.add_bucket_list_item.execute({ title: 'x' })).error).toMatch(/Not signed in/);

    // Another tab signed out: the token saved on this device is gone.
    localStorage.setItem('bucket-list:session-token', 'owner-token');
    wrapper.unmount();
    const again = mount(App);
    await flushPromises();
    localStorage.removeItem('bucket-list:session-token');
    postAction.mockClear();
    expect((await registered.update_bucket_list_item.execute({ id: '1', title: 'x' })).error).toMatch(/Not signed in/);
    expect(postAction).not.toHaveBeenCalled();
    again.unmount();
  });
});
