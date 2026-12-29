import { useState } from 'preact/hooks';

// localStorage keys are the same as the old homepage, so settings carry over on the same origin.
export const load = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
};

export const save = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: the setting just isn't remembered */
  }
};

// useState that is read from and written to localStorage.
export const useStored = (key, fallback) => {
  const [value, setValue] = useState(() => load(key, fallback));
  const set = (next) =>
    setValue((prev) => {
      const v = typeof next === 'function' ? next(prev) : next;
      save(key, v);
      return v;
    });
  return [value, set];
};

// Value cached with a timestamp: returns data if younger than maxMs, else null.
export const loadFresh = (key, maxMs) => {
  const c = load(key, null);
  return c && Date.now() - c.at < maxMs ? c.data : null;
};

export const saveFresh = (key, data) => save(key, { at: Date.now(), data });
