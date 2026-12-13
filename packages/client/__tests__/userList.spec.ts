// @vitest-environment jsdom
// oxlint-disable typescript/explicit-function-return-type, eslint/new-cap, eslint/no-script-url, vitest/prefer-import-in-mock
import type { WalineUser } from '@waline/api';
import { describe, expect, it, vi } from 'vitest';

import { UserList } from '../src/widgets/userList.js';

const { getUserList } = vi.hoisted(() => ({
  getUserList: vi.fn<() => Promise<WalineUser[]>>(),
}));

vi.mock('@waline/api', () => ({ getUserList }));
vi.mock('../src/utils/index.js', () => ({ getRoot: (el: HTMLElement) => el }));

const render = async (fields: Partial<WalineUser>, mode: 'list' | 'wall' = 'list') => {
  const root = document.createElement('div');
  const user = { nick: 'Guest', avatar: '/avatar.png', count: 1, link: '', ...fields };
  getUserList.mockResolvedValueOnce([user]);
  const result = await UserList({
    el: root,
    serverURL: 'https://comments.example',
    count: 5,
    mode,
    lang: 'en',
  });
  return { root, result };
};

describe(UserList, () => {
  it('renders user-provided fields as literal text', async () => {
    const nick = '"><b>Guest</b>';
    const label = '<i>Editor</i>';
    const link = '"><span>Link</span>';
    const { root, result } = await render({ nick, label, avatar: nick, link });
    expect(root.querySelector('li')?.getAttribute('aria-label')).toBe(nick);
    expect(root.querySelector('img')?.alt).toBe(nick);
    expect(root.querySelector('img')?.hasAttribute('src')).toBe(false);
    expect(root.querySelector('.wl-user-name')?.firstChild?.textContent).toBe(nick);
    expect(root.querySelector('.wl-badge')?.textContent).toBe(label);
    expect(root.querySelector('.wl-user-meta')?.lastChild?.textContent).toBe(link);
    expect(root.querySelector('b, i, a, .wl-user-meta > span')).toBeNull();
    result.destroy();
    expect(root.childNodes).toHaveLength(0);
  });

  it.each(['javascript:void(0)', 'data:text/plain,example', 'file:///example', 'https://['])(
    'disables unsafe profile and avatar URLs: %s',
    async (url) => {
      const { root } = await render({ link: url, avatar: url });
      expect(root.querySelector('a, img[src]')).toBeNull();
    },
  );

  it('preserves badges and safe URLs in wall mode', async () => {
    const { root } = await render({ link: 'https://blog.example/', level: 2 }, 'wall');
    expect(root.querySelector('.wl-user-wall .wl-user-item a')?.getAttribute('href')).toBe(
      'https://blog.example/',
    );
    expect(root.querySelector('a')?.relList.contains('noopener')).toBe(true);
    expect(root.querySelector('img')?.src).toBe(new URL('/avatar.png', document.baseURI).href);
    expect(root.querySelector('.wl-user-badge')?.textContent).toBe('1');
    expect(root.querySelector('.wl-badge')?.textContent).toBeTruthy();
  });
});
