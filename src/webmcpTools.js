// WebMCP tools for the bucket list. The read tools are views of what
// the page already shows, built from the loaded tiles (no extra
// requests); the write tools are further down.

import { ApiError, postAction } from './services/api';
import { createItemDraft, toItemPayload } from './utils/itemDraft';

const MAX_NOTE = 2000;
const MAX_SHORT = 300;
const STATUSES = ['all', 'completed', 'uncompleted', 'in_progress'];

const trimText = (text, max) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

const clampInt = (value, fallback, min, max) => {
  const number = Number.parseInt(value, 10);
  if (Number.isNaN(number)) {
    return fallback;
  }
  return Math.min(Math.max(number, min), max);
};

const statusOf = (item) => {
  if (item.completed === true) {
    return 'completed';
  }
  return item.status === 'in_progress' ? 'in_progress' : 'uncompleted';
};

// Same meaning as the page's status filter.
const matchesStatus = (item, status) => {
  if (status === 'all') {
    return true;
  }
  if (status === 'uncompleted') {
    return item.completed !== true;
  }
  return statusOf(item) === status;
};

const summaryRow = (item) => ({
  id: item.id,
  title: item.title,
  category: item.category,
  target_age: item.targetAge,
  status: statusOf(item),
  completed_at: item.completedAt,
  next_action: trimText(item.nextAction, MAX_SHORT)
});

/**
 * Builds the WebMCP tool list. `state` holds the app's refs:
 * isAuthenticated, loading, error and tiles (normalized, sorted items).
 */
export const createBucketListTools = (state) => {
  const unavailable = () => {
    if (!state.isAuthenticated.value) {
      return { error: 'Not signed in. Sign in on the page first.' };
    }
    if (state.loading.value) {
      return { error: 'Items are still loading. Try again in a moment.' };
    }
    if (state.error.value) {
      return { error: `Items could not be loaded: ${state.error.value}` };
    }
    return null;
  };

  const countBy = (pick) => {
    const counts = new Map();
    state.tiles.value.forEach((item) => {
      const value = pick(item);
      if (value !== '' && value !== null) {
        counts.set(value, (counts.get(value) || 0) + 1);
      }
    });
    return [...counts.entries()];
  };

  return [
    {
      name: 'get_bucket_list_summary',
      description:
        'Counts of bucket list items: total, completed, in progress, not completed, and counts per category and per target age.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      execute: async () => {
        const blocked = unavailable();
        if (blocked) {
          return blocked;
        }
        const tiles = state.tiles.value;
        const count = (status) => tiles.filter((item) => statusOf(item) === status).length;
        return {
          total: tiles.length,
          completed: count('completed'),
          in_progress: count('in_progress'),
          not_completed: tiles.length - count('completed'),
          categories: countBy((item) => item.category)
            .map(([name, n]) => ({ name, count: n })),
          target_ages: countBy((item) => item.targetAge)
            .map(([age, n]) => ({ age, count: n }))
        };
      }
    },
    {
      name: 'list_bucket_list_items',
      description:
        'List bucket list items in page order (not completed first by target age, then completed by date). Optional filters: category, target_age, status, text query. Returns id, title, category, target_age, status, completed_at, next_action.',
      inputSchema: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'Exact category name, as in get_bucket_list_summary.' },
          target_age: { type: 'string', description: 'Target age, e.g. "40" or a label such as "Kids".' },
          status: {
            type: 'string',
            enum: STATUSES,
            description: 'all (default), completed, uncompleted (includes in_progress) or in_progress.'
          },
          query: { type: 'string', description: 'Case-insensitive text to find in title, note or next action.' },
          limit: { type: 'integer', minimum: 1, maximum: 100, default: 20, description: 'Max items to return (default 20).' },
          offset: { type: 'integer', minimum: 0, default: 0, description: 'Items to skip, for paging.' }
        }
      },
      annotations: { readOnlyHint: true },
      execute: async (input = {}) => {
        const blocked = unavailable();
        if (blocked) {
          return blocked;
        }
        const status = STATUSES.includes(input.status) ? input.status : 'all';
        const query = typeof input.query === 'string' ? input.query.trim().toLowerCase() : '';
        const hasAge = input.target_age !== undefined && input.target_age !== null && input.target_age !== '';
        const matches = state.tiles.value.filter((item) => {
          if (input.category && item.category !== input.category) {
            return false;
          }
          if (hasAge && String(item.targetAge) !== String(input.target_age)) {
            return false;
          }
          if (!matchesStatus(item, status)) {
            return false;
          }
          return !query || [item.title, item.note, item.nextAction]
            .some((text) => text.toLowerCase().includes(query));
        });
        const limit = clampInt(input.limit, 20, 1, 100);
        const offset = clampInt(input.offset, 0, 0, Number.MAX_SAFE_INTEGER);
        const items = matches.slice(offset, offset + limit).map(summaryRow);
        return { total_matches: matches.length, offset, returned: items.length, items };
      }
    },
    {
      name: 'get_bucket_list_item',
      description:
        'Full details of one bucket list item by id: title, category, target age, status, note, progress, next action, completion date and image link.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Item id from list_bucket_list_items.' }
        },
        required: ['id']
      },
      annotations: { readOnlyHint: true },
      execute: async (input = {}) => {
        const blocked = unavailable();
        if (blocked) {
          return blocked;
        }
        const item = state.tiles.value.find((tile) => String(tile.id) === String(input.id));
        if (!item) {
          return { error: `No item with id ${input.id}.` };
        }
        return {
          ...summaryRow(item),
          next_action: trimText(item.nextAction, MAX_NOTE),
          note: trimText(item.note, MAX_NOTE),
          progress: trimText(item.progress, MAX_NOTE),
          has_image: item.imageUrl !== '',
          // data: URLs are large inline images; only links are returned.
          image_url: /^https?:\/\//.test(item.imageUrl) ? item.imageUrl : null
        };
      }
    }
  ];
};

// Write tools: the same add / edit / delete the editor does, sent with
// the existing add_item / update_item / delete_item actions.
//
// They act only as the session the page is signed in with (Google or a
// share link). Right before the request, and again after it returns,
// each call checks that this is still the page's session and the one
// saved on this device. If the user signed out, opened another share
// link or the session expired, nothing is written, and a result that
// comes back late is neither returned nor put on the screen.

const AGE_CHOICES = [40, 50, 60, 70, 80, 90, 100];
const STATUS_INPUT = { not_started: '', in_progress: 'in_progress' };
const TEXT_FIELDS = [
  ['category', 'category'],
  ['note', 'note'],
  ['next_action', 'nextAction'],
  ['progress', 'progress']
];
const PUBLIC_NOTE =
  'The bucket list is also published as a public blog article, so the change may become visible to other people.';

const sessionChanged = () => {
  const err = new Error('session changed');
  err.sessionChanged = true;
  return err;
};

const failure = (err, what) => {
  if (err && err.sessionChanged) {
    return { error: 'The session changed or ended. Sign in on the page again.' };
  }
  if (err instanceof ApiError && err.isAuthError) {
    return { error: 'The sign-in or share link is no longer valid. Sign in on the page again.' };
  }
  return { error: `Could not ${what}: ${(err && err.message) || 'request failed'}` };
};

const isDateText = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

// Applies the tool input to an editor draft, like typing into the
// editor. Returns { draft, changed } or { error }.
const applyInput = (draft, input, { requireTitle }) => {
  const changed = [];
  if (input.title !== undefined || requireTitle) {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (!title) {
      return { error: requireTitle ? 'title is required.' : 'title cannot be empty.' };
    }
    draft.title = title;
    changed.push('title');
  }
  for (const [key, field] of TEXT_FIELDS) {
    if (input[key] !== undefined) {
      if (typeof input[key] !== 'string') {
        return { error: `${key} must be a string.` };
      }
      draft[field] = key === 'category' ? input[key].trim() : input[key];
      changed.push(key);
    }
  }
  if (input.target_age !== undefined) {
    const age = Number(input.target_age);
    if (!AGE_CHOICES.includes(age) || String(input.target_age).trim() === '') {
      return { error: `target_age must be one of ${AGE_CHOICES.join(', ')}.` };
    }
    draft.targetAge = age;
    changed.push('target_age');
  }
  if (input.image_url !== undefined) {
    const url = typeof input.image_url === 'string' ? input.image_url.trim() : null;
    if (url === null || (url !== '' && !/^https?:\/\/\S+$/.test(url))) {
      return { error: 'image_url must be an http(s) link, or "" to remove the image.' };
    }
    draft.imageUrl = url;
    changed.push('image_url');
  }
  if (input.status !== undefined) {
    if (!Object.hasOwn(STATUS_INPUT, input.status)) {
      return { error: 'status must be "not_started" or "in_progress".' };
    }
    draft.status = STATUS_INPUT[input.status];
    changed.push('status');
  }
  if (input.completed !== undefined) {
    if (typeof input.completed !== 'boolean') {
      return { error: 'completed must be true or false.' };
    }
    draft.completed = input.completed;
    changed.push('completed');
  }
  if (input.completed_date !== undefined) {
    const date = typeof input.completed_date === 'string' ? input.completed_date.trim() : null;
    if (date === null || (date !== '' && !isDateText(date))) {
      return { error: 'completed_date must be a date like "2026-12-31", or "" to clear it.' };
    }
    if (date !== '' && !draft.completed) {
      return { error: 'completed_date needs completed: true.' };
    }
    draft.completedDate = date;
    changed.push('completed_date');
  }
  return { draft, changed };
};

const itemFields = {
  category: { type: 'string', description: 'Category name, e.g. one already in use (see get_bucket_list_summary).' },
  target_age: { type: 'integer', enum: AGE_CHOICES, description: 'Target age decade, as on the editor: 40, 50, ... 100.' },
  note: { type: 'string', description: 'Memo.' },
  next_action: { type: 'string', description: 'Next step.' },
  progress: { type: 'string', description: 'Progress memo.' },
  image_url: { type: 'string', description: 'Image link (http or https). "" removes the image.' },
  status: { type: 'string', enum: Object.keys(STATUS_INPUT), description: 'not_started or in_progress. Ignored while completed is true.' },
  completed: { type: 'boolean', description: 'true marks the item achieved.' },
  completed_date: { type: 'string', description: 'Date achieved as YYYY-MM-DD (Japan time). Only with completed: true. "" clears it.' }
};

/**
 * Builds the WebMCP write tools. `state` holds:
 * tiles, loading, error (refs), currentSession() and isCurrentSession(s)
 * from useAuth, reload() (the page's loadTiles) and onAuthError(message).
 */
export const createBucketListWriteTools = (state) => {
  const notSignedIn = { error: 'Not signed in. Sign in on the page (Google or a share link) first.' };

  // Sends one action as `session`, checking the session right before the
  // request and again after it, before anything is returned or shown.
  const write = async (session, action, payload) => {
    if (!state.isCurrentSession(session)) {
      throw sessionChanged();
    }
    let result;
    try {
      result = await postAction(session.auth, action, payload);
    } catch (err) {
      if (state.isCurrentSession(session) && err instanceof ApiError && err.isAuthError) {
        state.onAuthError(err.message);
      }
      throw err;
    }
    if (!state.isCurrentSession(session)) {
      throw sessionChanged();
    }
    // Reload the list as the screen does after a save. Not awaited: the
    // editor keeps its own copy of what is being typed.
    Promise.resolve(state.reload()).catch(() => {});
    return result;
  };

  const tilesReady = () => {
    if (state.loading.value) {
      return { error: 'Items are still loading. Try again in a moment.' };
    }
    if (state.error.value) {
      return { error: `Items could not be loaded: ${state.error.value}` };
    }
    return null;
  };

  const findItem = (id) =>
    state.tiles.value.find((tile) => String(tile.id) === String(id));

  const idOf = (input) =>
    typeof input.id === 'string' || typeof input.id === 'number' ? String(input.id).trim() : '';

  return [
    {
      name: 'add_bucket_list_item',
      description:
        `Add a bucket list item as the signed-in user, like the editor's "add item". ${PUBLIC_NOTE}`,
      inputSchema: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Title of the item.' },
          ...itemFields
        },
        required: ['title']
      },
      annotations: { readOnlyHint: false },
      execute: async (input = {}) => {
        const session = state.currentSession();
        if (!session) {
          return notSignedIn;
        }
        const applied = applyInput(createItemDraft(null), input, { requireTitle: true });
        if (applied.error) {
          return applied;
        }
        const payload = toItemPayload(applied.draft, null);
        let result;
        try {
          result = await write(session, 'add_item', { item: payload });
        } catch (err) {
          return failure(err, 'add the item');
        }
        const id = result && (result.id ?? result.item?.id);
        return {
          ok: true,
          item: {
            id: typeof id === 'string' || typeof id === 'number' ? id : null,
            title: payload.title,
            category: payload.category,
            target_age: payload.target_age,
            status: payload.completed ? 'completed' : (payload.status || 'not_started')
          }
        };
      }
    },
    {
      name: 'update_bucket_list_item',
      description:
        `Change a bucket list item as the signed-in user, like saving the editor. Fields you leave out stay as they are. ${PUBLIC_NOTE}`,
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Item id from list_bucket_list_items.' },
          title: { type: 'string', description: 'New title. It cannot be empty.' },
          ...itemFields
        },
        required: ['id']
      },
      annotations: { readOnlyHint: false },
      execute: async (input = {}) => {
        const session = state.currentSession();
        if (!session) {
          return notSignedIn;
        }
        const id = idOf(input);
        if (!id) {
          return { error: 'id is required.' };
        }
        const blocked = tilesReady();
        if (blocked) {
          return blocked;
        }
        const item = findItem(id);
        if (!item) {
          return { error: `No item with id ${id}.` };
        }
        const applied = applyInput(createItemDraft(item), input, { requireTitle: false });
        if (applied.error) {
          return applied;
        }
        if (!applied.changed.length) {
          return { error: 'Give at least one field to change.' };
        }
        try {
          await write(session, 'update_item', { item: toItemPayload(applied.draft, item) });
        } catch (err) {
          return failure(err, 'update the item');
        }
        return { ok: true, updated: item.id, changed: applied.changed };
      }
    },
    {
      name: 'delete_bucket_list_item',
      description:
        `Delete a bucket list item as the signed-in user. This cannot be undone. The page asks for confirmation first, so confirm must be true. ${PUBLIC_NOTE}`,
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Item id from list_bucket_list_items.' },
          confirm: { type: 'boolean', description: 'Must be true: the user confirmed deleting this item.' }
        },
        required: ['id', 'confirm']
      },
      annotations: { readOnlyHint: false, destructiveHint: true },
      execute: async (input = {}) => {
        const session = state.currentSession();
        if (!session) {
          return notSignedIn;
        }
        const id = idOf(input);
        if (!id) {
          return { error: 'id is required.' };
        }
        if (input.confirm !== true) {
          return { error: 'Deleting cannot be undone. Set confirm: true once the user has agreed.' };
        }
        const blocked = tilesReady();
        if (blocked) {
          return blocked;
        }
        const item = findItem(id);
        if (!item) {
          return { error: `No item with id ${id}.` };
        }
        try {
          await write(session, 'delete_item', { id: item.id });
        } catch (err) {
          return failure(err, 'delete the item');
        }
        return { ok: true, deleted: item.id, title: item.title };
      }
    }
  ];
};
