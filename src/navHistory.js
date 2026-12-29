/**
 * Pure browser-style Back / Forward navigation history stack for Test desktop app.
 * Routes shape:
 *  - { view: 'dashboard', scope: { type: 'all' | 'unfiled' | 'folder', id?: string } }
 *  - { view: 'starred' | 'mistakes' | 'stats' | 'settings' }
 *  - { view: 'editor', editTestId: string }
 */

export function routeKey(entry) {
  if (!entry) return '';
  if (entry.view === 'dashboard') {
    const sc = entry.scope || { type: 'all' };
    return `dashboard:${sc.type}:${sc.id || ''}`;
  }
  if (entry.view === 'editor') {
    return `editor:${entry.editTestId || ''}`;
  }
  return String(entry.view || '');
}

export function isRouteValid(entry, db) {
  if (!entry) return false;
  if (entry.view === 'dashboard' && entry.scope?.type === 'folder') {
    return Boolean(db?.folders?.some((f) => f.id === entry.scope.id));
  }
  if (entry.view === 'editor') {
    return Boolean(db?.tests?.some((t) => t.id === entry.editTestId));
  }
  return ['dashboard', 'starred', 'mistakes', 'stats', 'courses', 'settings'].includes(entry.view);
}

export function createInitialHistory(initialEntry = { view: 'dashboard', scope: { type: 'all' } }) {
  return { stack: [initialEntry], index: 0 };
}

/** Pushes a new route entry, truncating forward entries and ignoring consecutive duplicates. */
export function pushHistory(state, nextEntry) {
  const cur = state.stack[state.index];
  if (routeKey(cur) === routeKey(nextEntry)) return state;
  const sliced = state.stack.slice(0, state.index + 1);
  const nextStack = [...sliced, nextEntry].slice(-80);
  return { stack: nextStack, index: nextStack.length - 1 };
}

/** Finds nearest valid index stepping backward (-1) or forward (+1), skipping deleted folders/tests. */
export function findValidHistoryStep(state, delta, db) {
  const step = delta < 0 ? -1 : 1;
  let idx = state.index + step;
  while (idx >= 0 && idx < state.stack.length) {
    if (isRouteValid(state.stack[idx], db)) return idx;
    idx += step;
  }
  return -1;
}

export function canGoBack(state, db) {
  return findValidHistoryStep(state, -1, db) >= 0;
}

export function canGoForward(state, db) {
  return findValidHistoryStep(state, 1, db) >= 0;
}

export function stepHistory(state, delta, db) {
  const targetIdx = findValidHistoryStep(state, delta, db);
  if (targetIdx < 0) return { state, entry: null };
  return {
    state: { ...state, index: targetIdx },
    entry: state.stack[targetIdx],
  };
}
