import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import { ApiError } from '../services/api';
import { createBucketListWriteTools } from '../webmcpTools';
import { normalizeItems } from '../utils/normalizeItems';
import { sortItems } from '../utils/sortItems';

// No request ever leaves the test: postAction is a mock.
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, postAction: vi.fn() };
});

const { postAction } = await import('../services/api');

const raw = [
  { id: 1, category: 'Travel', target_age: 40, title: 'See the aurora', note: 'Norway', next_action: 'Book', progress: 'saving', status: 'in_progress', image_url: 'data:image/png;base64,AAAA' },
  { id: 'b2', category: 'Food', target_age: 'Kids', title: 'Eat in Lyon', completed: true, completed_at: '2023-10-26T15:00:00.000Z' }
];

const makeState = () => {
  const live = { session: { epoch: 1, auth: { sessionToken: 'owner', shareToken: '' } } };
  const state = {
    live,
    tiles: ref(sortItems(normalizeItems(raw))),
    loading: ref(false),
    error: ref(''),
    currentSession: vi.fn(() => live.session),
    isCurrentSession: vi.fn((s) => Boolean(s && live.session && s.epoch === live.session.epoch)),
    reload: vi.fn().mockResolvedValue(undefined),
    onAuthError: vi.fn()
  };
  return state;
};

const toolsOf = (state) =>
  Object.fromEntries(createBucketListWriteTools(state).map((tool) => [tool.name, tool]));

const deferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('bucket list WebMCP write tools', () => {
  beforeEach(() => {
    postAction.mockReset().mockResolvedValue({ ok: true });
  });

  it('defines write tools with schemas and annotations', () => {
    const list = createBucketListWriteTools(makeState());
    expect(list.map((tool) => tool.name)).toEqual([
      'add_bucket_list_item',
      'update_bucket_list_item',
      'delete_bucket_list_item'
    ]);
    list.forEach((tool) => {
      expect(tool.annotations.readOnlyHint).toBe(false);
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.description).toMatch(/public blog article/);
    });
    expect(list[2].annotations.destructiveHint).toBe(true);
    expect(list[2].inputSchema.required).toEqual(['id', 'confirm']);
    expect(list[0].annotations.destructiveHint).toBeUndefined();
  });

  it('does nothing when not signed in', async () => {
    const state = makeState();
    state.live.session = null;
    const tools = toolsOf(state);
    expect(await tools.add_bucket_list_item.execute({ title: 'x' })).toEqual({ error: expect.stringMatching(/Not signed in/) });
    expect((await tools.update_bucket_list_item.execute({ id: '1', title: 'x' })).error).toMatch(/Not signed in/);
    expect((await tools.delete_bucket_list_item.execute({ id: '1', confirm: true })).error).toMatch(/Not signed in/);
    expect(await tools.add_bucket_list_item.execute()).toEqual({ error: expect.stringMatching(/Not signed in/) });
    expect(postAction).not.toHaveBeenCalled();
  });

  it('adds an item with the same payload the editor sends', async () => {
    const state = makeState();
    postAction.mockResolvedValue({ id: 'new-1' });
    const result = await toolsOf(state).add_bucket_list_item.execute({
      title: '  Climb Fuji ',
      category: ' Travel ',
      target_age: '60',
      note: 'summer',
      next_action: 'Buy boots',
      progress: '',
      image_url: 'https://example.com/fuji.jpg',
      status: 'in_progress'
    });
    expect(postAction).toHaveBeenCalledWith(
      { sessionToken: 'owner', shareToken: '' },
      'add_item',
      {
        item: {
          title: 'Climb Fuji',
          category: 'Travel',
          target_age: 60,
          note: 'summer',
          next_action: 'Buy boots',
          progress: '',
          status: 'in_progress',
          image_url: 'https://example.com/fuji.jpg',
          completed: false
        }
      }
    );
    expect(result).toEqual({
      ok: true,
      item: { id: 'new-1', title: 'Climb Fuji', category: 'Travel', target_age: 60, status: 'in_progress' }
    });
    expect(state.reload).toHaveBeenCalledTimes(1);
  });

  it('adds a completed item with its date, and reports ids only when one comes back', async () => {
    const state = makeState();
    postAction.mockResolvedValueOnce({ item: { id: 7 } });
    const done = await toolsOf(state).add_bucket_list_item.execute({
      title: 'Run a marathon', completed: true, completed_date: '2026-03-01', status: 'in_progress'
    });
    expect(postAction.mock.calls[0][2].item).toMatchObject({
      target_age: 50,
      status: '',
      completed: true,
      completed_at: '2026-02-28T15:00:00.000Z'
    });
    expect(done.item).toMatchObject({ id: 7, status: 'completed' });

    postAction.mockResolvedValueOnce({ id: { nested: true } });
    expect((await toolsOf(state).add_bucket_list_item.execute({ title: 'A' })).item)
      .toMatchObject({ id: null, status: 'not_started' });
    postAction.mockResolvedValueOnce(null);
    expect((await toolsOf(state).add_bucket_list_item.execute({ title: 'B' })).item.id).toBe(null);
  });

  it('validates input before any request', async () => {
    const { add_bucket_list_item: add, update_bucket_list_item: update } = toolsOf(makeState());
    const cases = [
      [add, {}, /title is required/],
      [add, { title: '   ' }, /title is required/],
      [add, { title: 3 }, /title is required/],
      [update, { id: '1', title: '' }, /title cannot be empty/],
      [add, { title: 'a', note: 5 }, /note must be a string/],
      [add, { title: 'a', category: null }, /category must be a string/],
      [add, { title: 'a', target_age: 45 }, /target_age must be one of 40, 50/],
      [add, { title: 'a', target_age: '' }, /target_age must be one of/],
      [add, { title: 'a', target_age: 'Kids' }, /target_age must be one of/],
      [add, { title: 'a', image_url: 'javascript:alert(1)' }, /image_url must be an http/],
      [add, { title: 'a', image_url: 3 }, /image_url must be an http/],
      [add, { title: 'a', status: 'done' }, /status must be/],
      [add, { title: 'a', status: 'toString' }, /status must be/],
      [add, { title: 'a', completed: 'yes' }, /completed must be true or false/],
      [add, { title: 'a', completed: true, completed_date: '2026-02-30' }, /completed_date must be a date/],
      [add, { title: 'a', completed: true, completed_date: '20260101' }, /completed_date must be a date/],
      [add, { title: 'a', completed: true, completed_date: 1 }, /completed_date must be a date/],
      [add, { title: 'a', completed_date: '2026-01-01' }, /needs completed: true/],
      [update, { id: '1', completed_date: '2026-01-01' }, /needs completed: true/]
    ];
    for (const [tool, input, message] of cases) {
      expect((await tool.execute(input)).error).toMatch(message);
    }
    expect(postAction).not.toHaveBeenCalled();
  });

  it('updates only the given fields on top of the loaded item', async () => {
    const state = makeState();
    const { update_bucket_list_item: update } = toolsOf(state);
    const result = await update.execute({ id: 1, progress: 'flights booked', image_url: '' });
    expect(result).toEqual({ ok: true, updated: 1, changed: ['progress', 'image_url'] });
    expect(postAction).toHaveBeenCalledWith(
      { sessionToken: 'owner', shareToken: '' },
      'update_item',
      {
        item: {
          id: 1,
          title: 'See the aurora',
          category: 'Travel',
          target_age: 40,
          note: 'Norway',
          next_action: 'Book',
          progress: 'flights booked',
          status: 'in_progress',
          image_url: '',
          completed: false
        }
      }
    );
    expect(state.reload).toHaveBeenCalledTimes(1);

    // A completed item keeps its label age, image and date when untouched.
    await update.execute({ id: 'b2', note: 'again', completed_date: '' });
    expect(postAction.mock.calls[1][2].item).toEqual({
      id: 'b2',
      title: 'Eat in Lyon',
      category: 'Food',
      target_age: 'Kids',
      note: 'again',
      next_action: '',
      progress: '',
      status: '',
      image_url: '',
      completed: true
    });
    await update.execute({ id: 'b2', title: 'Eat in Paris', status: 'not_started', completed: false });
    expect(postAction.mock.calls[2][2].item).toMatchObject({ title: 'Eat in Paris', completed: false, status: '' });
    expect(postAction.mock.calls[2][2].item.completed_at).toBeUndefined();
  });

  it('needs a known id, loaded items and at least one change to update', async () => {
    const state = makeState();
    const { update_bucket_list_item: update } = toolsOf(state);
    expect((await update.execute({ title: 'x' })).error).toMatch(/id is required/);
    expect((await update.execute({ id: { x: 1 } })).error).toMatch(/id is required/);
    expect((await update.execute({ id: '99', title: 'x' })).error).toMatch(/No item with id 99/);
    expect((await update.execute({ id: '1' })).error).toMatch(/at least one field/);
    state.loading.value = true;
    expect((await update.execute({ id: '1', title: 'x' })).error).toMatch(/still loading/);
    state.loading.value = false;
    state.error.value = 'boom';
    expect((await update.execute({ id: '1', title: 'x' })).error).toMatch(/could not be loaded: boom/);
    expect(postAction).not.toHaveBeenCalled();
  });

  it('deletes only with confirm: true and a known item', async () => {
    const state = makeState();
    const { delete_bucket_list_item: remove } = toolsOf(state);
    expect((await remove.execute({ confirm: true })).error).toMatch(/id is required/);
    expect((await remove.execute({ id: '1' })).error).toMatch(/confirm: true/);
    expect((await remove.execute({ id: '1', confirm: 'true' })).error).toMatch(/confirm: true/);
    expect((await remove.execute({ id: '404', confirm: true })).error).toMatch(/No item with id 404/);
    state.loading.value = true;
    expect((await remove.execute({ id: '1', confirm: true })).error).toMatch(/still loading/);
    state.loading.value = false;
    expect(postAction).not.toHaveBeenCalled();

    expect(await remove.execute({ id: '1', confirm: true }))
      .toEqual({ ok: true, deleted: 1, title: 'See the aurora' });
    expect(postAction).toHaveBeenCalledWith(
      { sessionToken: 'owner', shareToken: '' }, 'delete_item', { id: 1 }
    );
    expect(state.reload).toHaveBeenCalledTimes(1);
  });

  it('writes nothing when the session ends between the start and the request', async () => {
    const state = makeState();
    // currentSession still answers, but it is no longer the page's session
    // by the time the request would go out (signed out in another tab).
    state.isCurrentSession.mockReturnValue(false);
    const tools = toolsOf(state);
    for (const [tool, input] of [
      [tools.add_bucket_list_item, { title: 'a' }],
      [tools.update_bucket_list_item, { id: '1', title: 'a' }],
      [tools.delete_bucket_list_item, { id: '1', confirm: true }]
    ]) {
      expect((await tool.execute(input)).error).toMatch(/session changed or ended/);
    }
    expect(postAction).not.toHaveBeenCalled();
    expect(state.reload).not.toHaveBeenCalled();
  });

  it('neither returns nor shows a result when the session changes during the request', async () => {
    const state = makeState();
    const pending = deferred();
    postAction.mockReturnValue(pending.promise);
    const call = toolsOf(state).add_bucket_list_item.execute({ title: 'a' });
    await Promise.resolve();
    expect(postAction).toHaveBeenCalledTimes(1);
    // Switched to another share link while the request was out.
    state.live.session = { epoch: 2, auth: { sessionToken: '', shareToken: 'other' } };
    pending.resolve({ id: 'secret-id' });
    const result = await call;
    expect(result).toEqual({ error: expect.stringMatching(/session changed or ended/) });
    expect(JSON.stringify(result)).not.toContain('secret-id');
    expect(state.reload).not.toHaveBeenCalled();
  });

  it('signs the page out on an expired session, but not after a switch', async () => {
    const state = makeState();
    postAction.mockRejectedValueOnce(new ApiError('expired', 401));
    const expired = await toolsOf(state).update_bucket_list_item.execute({ id: '1', title: 'x' });
    expect(expired.error).toMatch(/no longer valid/);
    expect(state.onAuthError).toHaveBeenCalledWith('expired');

    const pending = deferred();
    postAction.mockReturnValueOnce(pending.promise);
    const call = toolsOf(state).delete_bucket_list_item.execute({ id: '1', confirm: true });
    await Promise.resolve();
    state.live.session = null;
    pending.reject(new ApiError('forbidden', 403));
    expect((await call).error).toMatch(/no longer valid/);
    expect(state.onAuthError).toHaveBeenCalledTimes(1);
    expect(state.reload).not.toHaveBeenCalled();
  });

  it('reports other failures and swallows refresh errors', async () => {
    const state = makeState();
    postAction.mockRejectedValueOnce(new ApiError('sheet locked', 500));
    expect((await toolsOf(state).add_bucket_list_item.execute({ title: 'a' })).error)
      .toBe('Could not add the item: sheet locked');
    postAction.mockRejectedValueOnce('weird');
    expect((await toolsOf(state).delete_bucket_list_item.execute({ id: '1', confirm: true })).error)
      .toBe('Could not delete the item: request failed');
    expect(state.onAuthError).not.toHaveBeenCalled();

    state.reload.mockRejectedValueOnce(new Error('reload failed'));
    expect((await toolsOf(state).update_bucket_list_item.execute({ id: '1', note: '' })).ok).toBe(true);
  });
});
