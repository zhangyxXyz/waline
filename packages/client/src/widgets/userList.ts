import type { WalineUser } from '@waline/api';
import { getUserList } from '@waline/api';

import { getLocale } from '../config/index.js';
import type { WalineLocale } from '../typings/index.js';
import { getRoot } from '../utils/index.js';
import { resolveHttpUrl } from '../utils/path.js';

export interface WalineUserListOptions {
  /**
   * Waline 服务端地址
   *
   * Waline serverURL
   */
  serverURL: string;

  /**
   * 获取用户列表的数量
   *
   * Fetch number of user list
   */
  count: number;

  /**
   * 需要挂载的元素
   *
   * Element to be mounted
   */
  el?: string | HTMLElement;

  /**
   * 错误提示消息所使用的语言
   *
   * Language of error message
   *
   * @default navigator.language
   */
  lang?: string;

  /**
   * 自定义 waline 语言显示
   *
   * @see [自定义语言](https://waline.js.org/guide/features/i18n.html)
   *
   * Custom display language in waline
   * @see [I18n](https://waline.js.org/en/guide/features/i18n.html)
   */
  locale?: WalineLocale;

  /**
   * 列表模式还是头像墙模式
   *
   * List mode or avatar wall mode
   *
   * @default 'list'
   */
  mode?: 'list' | 'wall';
}

export interface WalineUserListResult {
  /**
   * 用户数据
   *
   * User Data
   */
  users: WalineUser[];

  /**
   * 取消挂载挂件
   *
   * Umount widget
   */
  destroy: () => void;
}

export const UserList = ({
  el,
  serverURL,
  count,
  locale,
  lang = typeof navigator === 'undefined' ? 'en-US' : navigator.language,
  mode = 'list',
}: WalineUserListOptions): Promise<WalineUserListResult> => {
  const root = typeof document === 'undefined' ? null : getRoot(el);
  const controller = new AbortController();

  return getUserList({
    serverURL,
    pageSize: count,
    lang,
    signal: controller.signal,
  }).then((users) => {
    if (!root || users.length === 0) {
      return {
        users,
        destroy: (): void => {
          controller.abort();
        },
      };
    }

    const localeData = {
      ...getLocale(lang),
      ...(typeof locale === 'object' ? locale : {}),
    };

    const doc = root.ownerDocument;
    const list = doc.createElement('ul');
    list.className = mode === 'wall' ? 'wl-user-wall' : 'wl-user-list';

    const badge = (text: string, className = 'wl-badge'): HTMLSpanElement => {
      const element = doc.createElement('span');
      element.className = className;
      element.textContent = text;
      return element;
    };

    const userMeta = (user: WalineUser): HTMLDivElement => {
      const meta = doc.createElement('div');
      meta.className = 'wl-user-meta';
      const name = doc.createElement('div');
      name.className = 'wl-user-name';
      name.textContent = user.nick;
      if (typeof user.level === 'number') {
        name.append(badge(localeData[`level${user.level}`] ?? `Level ${user.level}`));
      }
      if (user.label) name.append(badge(user.label));
      meta.append(name, user.link || '');
      return meta;
    };

    const userAvatar = (user: WalineUser, index: number): HTMLDivElement => {
      const avatar = doc.createElement('div');
      avatar.className = 'wl-user-avatar';
      const image = doc.createElement('img');
      const src = resolveHttpUrl(user.avatar, doc.baseURI);
      if (src) image.src = src;
      image.alt = user.nick;
      avatar.append(image, badge(String(index + 1), 'wl-user-badge'));
      return avatar;
    };

    for (const [index, user] of users.entries()) {
      const item = doc.createElement('li');
      item.className = 'wl-user-item';
      item.setAttribute('aria-label', user.nick);

      let content: HTMLElement = item;
      const href = resolveHttpUrl(user.link, doc.baseURI);
      if (href) {
        const link = doc.createElement('a');
        link.href = href;
        link.target = '_blank';
        link.rel = 'ugc nofollow noopener noreferrer';
        item.append(link);
        content = link;
      }
      content.append(userAvatar(user, index), userMeta(user));
      list.append(item);
    }
    root.replaceChildren(list);

    return {
      users,
      destroy: (): void => {
        controller.abort();
        list.remove();
      },
    };
  });
};
