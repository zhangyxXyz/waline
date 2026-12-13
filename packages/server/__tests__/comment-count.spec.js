// oxlint-disable vitest/no-hooks
import http from 'node:http';
import { createRequire } from 'node:module';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchCommentCount } from '../../api/src/commentCount.js';

process.env.SQLITE_PATH = `/tmp/test-waline-count-${process.pid}.sqlite`;
process.env.JWT_TOKEN = 'test-jwt-secret';

const require = createRequire(import.meta.url);
const main = require('../index.js');
const commentCount = vi.fn();
const commentSelect = vi.fn();
const oauthUrl = 'https://oauth.example.com';
const originalFetch = globalThis.fetch;

const handler = main({
  oauthUrl,
  customModel: (modelName) => {
    if (modelName === 'Comment') {
      return { count: commentCount, select: commentSelect };
    }

    if (modelName === 'Users') {
      return { select: async () => [] };
    }
  },
});

describe('comment count API', () => {
  let port, server;

  beforeAll(async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, options) => {
      if (url === oauthUrl) {
        return Promise.resolve(Response.json({ services: [] }));
      }

      return originalFetch(url, options);
    });
    server = http.createServer(handler);
    await new Promise((resolve) => {
      server.listen(0, resolve);
    });
    ({ port } = server.address());
  });

  beforeEach(() => {
    commentCount.mockReset();
    commentCount.mockImplementation(async (_where, options) => (options?.group ? [] : 0));
    commentSelect.mockReset();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    delete process.env.SQLITE_PATH;
    delete process.env.JWT_TOKEN;
    await new Promise((resolve) => {
      server.close(resolve);
    });
  });

  const fetchCount = (urls) =>
    fetch(
      `http://localhost:${port}/api/comment?type=count&${urls
        .map((url) => `url=${encodeURIComponent(url)}`)
        .join('&')}`,
    ).then((response) => response.json());

  it('serves public statistics without a page path or sensitive fields', async () => {
    commentSelect.mockResolvedValueOnce([
      {
        nick: 'Visitor',
        mail: 'private@example.test',
        status: 'approved',
        visibility: 'public',
        insertedAt: '2026-01-01',
        ip: '',
      },
      { nick: 'Secret', status: 'approved', visibility: 'private', insertedAt: '2026-01-01' },
    ]);
    const response = await fetch(`http://localhost:${port}/api/comment?type=statistics`);
    const body = await response.json();
    expect(body.errno).toBe(0);
    expect(body.data.version).toBe(1);
    expect(body.data.total).toBe(1);
    expect(JSON.stringify(body)).not.toMatch(/Secret|private@example|"ip"|"mail"/u);
    expect(commentSelect.mock.calls[0][0].status).toBe('approved');
  });

  it('uses a scalar database count for one URL', async () => {
    commentCount.mockResolvedValueOnce(7);

    const body = await fetchCount(['/single']);

    expect(body.data).toStrictEqual([7]);
    expect(commentCount).toHaveBeenCalledExactlyOnceWith({
      status: ['NOT IN', ['waiting', 'spam']],
      url: ['IN', ['/single']],
    });
    expect(commentSelect).not.toHaveBeenCalled();
  });

  it('serves paginated public comment metadata', async () => {
    commentSelect.mockResolvedValueOnce(
      Array.from({ length: 25 }, (_, i) => ({
        objectId: i + 1,
        nick: 'Visitor',
        status: 'approved',
        visibility: 'public',
        url: '/guestbook/',
        comment: '**Hello** from the comment',
        link: 'https://example.test/',
        mail: 'hidden@example.test',
        ip: '',
        ua: 'Mozilla/5.0',
        insertedAt: '2026-01-01',
      })),
    );
    const body = await fetch(
      `http://localhost:${port}/api/comment?type=statistics-comments&page=2`,
    ).then((response) => response.json());
    expect(body.errno).toBe(0);
    expect(body.data.page).toBe(2);
    expect(body.data.total).toBe(25);
    expect(body.data.items).toHaveLength(5);
    expect(body.data.items[0].comment).toContain('<strong>Hello</strong>');
    expect(body.data.items[0].link).toBe('https://example.test/');
    expect(body.data.items[0].avatar).toMatch(/^https:/u);
    expect(JSON.stringify(body.data.items)).not.toMatch(
      /hidden@example|"mail"|"ip"|"user_id"|"orig"/u,
    );
  });

  it('rejects invalid public comment pagination before querying storage', async () => {
    const invalid = await fetch(
      `http://localhost:${port}/api/comment?type=statistics-comments&page=0`,
    ).then((response) => response.json());
    expect(invalid.errno).not.toBe(0);
    expect(commentSelect).not.toHaveBeenCalled();
  });

  it('uses grouped counts for multiple URLs and fills missing values', async () => {
    commentCount.mockResolvedValueOnce([
      { url: '/first', count: 3 },
      { url: '/third', count: 1 },
    ]);

    const body = await fetchCount(['/first', '/second', '/third']);

    expect(body.data).toStrictEqual([3, 0, 1]);
    expect(commentCount).toHaveBeenCalledExactlyOnceWith(
      {
        status: ['NOT IN', ['waiting', 'spam']],
        url: ['IN', ['/first', '/second', '/third']],
      },
      { group: ['url'] },
    );
    expect(commentSelect).not.toHaveBeenCalled();
  });

  it('returns one zero per comma-separated URL sent by the official client API', async () => {
    const counts = await fetchCommentCount({
      serverURL: `http://localhost:${port}`,
      paths: ['/post-a/', '/post-b/'],
      lang: 'en-US',
    });

    expect(counts).toStrictEqual([0, 0]);
    expect(commentCount).toHaveBeenCalledExactlyOnceWith(
      {
        status: ['NOT IN', ['waiting', 'spam']],
        url: ['IN', ['/post-a/', '/post-b/']],
      },
      { group: ['url'] },
    );
  });

  it('preserves CSV request order, duplicate URLs and missing counts', async () => {
    commentCount.mockResolvedValueOnce([
      { url: '/first', count: 3 },
      { url: '/third', count: 1 },
    ]);

    const body = await fetchCount(['/third,/second,/first,/third']);

    expect(body).toStrictEqual({ errno: 0, errmsg: '', data: [1, 0, 3, 1] });
    expect(commentCount).toHaveBeenCalledExactlyOnceWith(
      {
        status: ['NOT IN', ['waiting', 'spam']],
        url: ['IN', ['/third', '/second', '/first', '/third']],
      },
      { group: ['url'] },
    );
  });
});
