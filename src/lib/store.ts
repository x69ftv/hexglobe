import { useSyncExternalStore } from 'react';

export interface Store<T extends object> {
  get(): T;
  set(patch: Partial<T> | ((state: T) => Partial<T>)): void;
  subscribe(listener: () => void): () => void;
}

interface StoreOptions {
  persistKey?: string;
  /** Debounce for localStorage writes. */
  persistDelayMs?: number;
}

/** Tiny external store (no deps). Selectors must return stable references or primitives. */
export function createStore<T extends object>(initial: T, opts: StoreOptions = {}): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  let saveTimer: ReturnType<typeof setTimeout> | undefined;

  if (opts.persistKey) {
    try {
      const raw = localStorage.getItem(opts.persistKey);
      if (raw) state = { ...initial, ...(JSON.parse(raw) as Partial<T>) };
    } catch {
      /* corrupt or unavailable storage: fall back to defaults */
    }
  }

  const persist = () => {
    if (!opts.persistKey) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(opts.persistKey!, JSON.stringify(state));
      } catch {
        /* quota / private mode */
      }
    }, opts.persistDelayMs ?? 250);
  };

  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...next };
      persist();
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useStore<T extends object, S>(store: Store<T>, selector: (s: T) => S): S {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()));
}
