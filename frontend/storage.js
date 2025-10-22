const STORAGE_KEY = 'subreddit-sim-state';

export function saveState(partial) {
  const existing = loadState();
  const next = { ...existing, ...partial };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch (error) {
    console.error('Failed to load state', error);
    return {};
  }
}

export function clearState() {
  localStorage.removeItem(STORAGE_KEY);
}
