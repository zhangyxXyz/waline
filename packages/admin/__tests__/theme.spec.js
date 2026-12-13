import { describe, expect, it, vi } from 'vitest';

import { createTheme } from '../src/utils/theme.js';

const key = 'waline-admin-theme';
const browser = (value) => {
  const media = new EventTarget();
  media.matches = true;
  const view = new EventTarget();
  view.matchMedia = () => media;
  view.document = { documentElement: { dataset: {} } };
  view.localStorage = {
    getItem: vi.fn(() => value),
    setItem: vi.fn(),
  };
  return { view, media, root: view.document.documentElement.dataset };
};

describe('admin theme preference', () => {
  it('follows the system on first visit, persists manual choices and resumes tracking', () => {
    const { view, media, root } = browser();
    const theme = createTheme(view);
    expect(theme.current()).toBe('system');
    expect(root.theme).toBe('dark');
    theme.select('light');
    expect(view.localStorage.setItem).toHaveBeenCalledWith(key, 'light');
    media.dispatchEvent(new Event('change'));
    expect(root.theme).toBe('light');
    theme.select('system');
    expect(root.theme).toBe('dark');
    media.matches = false;
    media.dispatchEvent(new Event('change'));
    expect(root.theme).toBe('light');
  });

  it('restores saved preferences, ignores unrelated keys and tracks changes from other tabs', () => {
    const { view, root } = browser('light');
    const theme = createTheme(view);
    expect(root.theme).toBe('light');
    const listener = vi.fn();
    const unsubscribe = theme.subscribe(listener);
    const storage = (name, newValue) =>
      view.dispatchEvent(Object.assign(new Event('storage'), { key: name, newValue }));
    storage('unrelated', 'dark');
    expect(listener).not.toHaveBeenCalled();
    storage(key, 'dark');
    expect(root.theme).toBe('dark');
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    storage(null, null);
    expect(theme.current()).toBe('system');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('allows manual switching without browser storage', () => {
    const { view, root } = browser('invalid');
    expect(createTheme(view).current()).toBe('system');
    Object.defineProperty(view, 'localStorage', {
      get() {
        throw new Error('Unavailable');
      },
    });
    const theme = createTheme(view);
    theme.select('light');
    expect(root.theme).toBe('light');
    expect(theme.current()).toBe('light');
  });
});
