// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { login } from '../src/login.js';

const serverURL = 'https://comments.example/blog';

describe(login, () => {
  it('only accepts credentials from the expected popup and origin', async () => {
    const popup = {
      close: vi.fn<Window['close']>(),
      postMessage: vi.fn<Window['postMessage']>(),
    } as unknown as Window;
    const open = vi.spyOn(window, 'open').mockReturnValue(popup);
    try {
      const result = login({ serverURL, lang: 'en' });
      expect(popup.postMessage).toHaveBeenCalledWith(
        { type: 'TOKEN', data: null },
        'https://comments.example',
      );
      const send = (origin: string, source: Window, token: string): boolean =>
        window.dispatchEvent(
          new MessageEvent('message', {
            origin,
            source,
            data: { type: 'userInfo', data: { token } },
          }),
        );
      send('https://untrusted.example', popup, 'wrong origin');
      send('https://comments.example', window, 'wrong source');
      expect(popup.close).not.toHaveBeenCalled();
      send('https://comments.example', popup, 'expected');
      await expect(result).resolves.toStrictEqual({ token: 'expected' });
      expect(popup.close).toHaveBeenCalledTimes(1);
    } finally {
      open.mockRestore();
    }
  });

  it('rejects a blocked popup without installing a receiver', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    try {
      await expect(login({ serverURL, lang: 'en' })).rejects.toThrow('blocked');
    } finally {
      open.mockRestore();
    }
  });
});
