import { createContext } from 'react';

export const ThemeContext = createContext(null);
export const themeModes = ['light', 'dark', 'system'];
const key = 'waline-admin-theme';

const normalize = (value) => (themeModes.includes(value) ? value : 'system');

// Keep the preference across route changes even if storage is blocked.
export const createTheme = (view) => {
  const listeners = new Set();
  const media = view.matchMedia?.('(prefers-color-scheme: dark)');
  let mode = 'system';

  const apply = () => {
    view.document.documentElement.dataset.theme =
      mode === 'system' ? (media?.matches ? 'dark' : 'light') : mode;
  };

  const update = (value) => {
    mode = normalize(value);
    apply();
    for (const listener of listeners) listener();
  };

  try {
    mode = normalize(view.localStorage.getItem(key));
  } catch {
    // The system preference is still available in restricted browsing contexts.
  }
  apply();
  media?.addEventListener?.('change', apply);
  view.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) update(event.newValue);
  });

  return {
    current: () => mode,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    select(value) {
      update(value);
      try {
        view.localStorage.setItem(key, mode);
      } catch {
        // A failed write should not prevent switching the current page.
      }
    },
  };
};
