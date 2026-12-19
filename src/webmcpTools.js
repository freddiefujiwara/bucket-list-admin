// WebMCP tools for the bucket list: read-only views of what the page
// already shows, built from the loaded tiles (no extra requests).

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
