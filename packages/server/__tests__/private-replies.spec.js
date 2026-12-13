import fs from 'node:fs';
// oxlint-disable vitest/no-hooks
// Real HTTP authentication/controllers and MySQL WHERE compiler, with an
// isolated in-memory SQL transport. No production services are contacted.
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
process.env.MYSQL_DB = 'private_reply_test';
process.env.JWT_TOKEN = 'private-reply-test-secret';
process.env.IPQPS = '0';
const regionDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'waline-region-test-'));
process.env.REGION_SETTINGS_FILE = path.join(regionDirectory, 'settings.json');
process.env.DASHBOARD_SETTINGS_FILE = path.join(regionDirectory, 'dashboard.json');
const dashboard = require('../src/service/dashboard-settings.js');
const main = require('../index.js');
const jwt = require('jsonwebtoken');
const { Parser } = require('think-model-mysql');
const parser = new Parser();
const db = new DatabaseSync(':memory:');
const schema = `CREATE TABLE Comment (
 id INTEGER PRIMARY KEY, user_id INTEGER, comment TEXT, insertedAt TEXT, ip TEXT,
 link TEXT, mail TEXT, nick TEXT, pid INTEGER, rid INTEGER, sticky INTEGER,
 status TEXT DEFAULT 'approved', "like" INTEGER DEFAULT 0, ua TEXT, url TEXT,
 createdAt TEXT, updatedAt TEXT, visibility TEXT DEFAULT 'public',
 private_user_a INTEGER, private_user_b INTEGER, visibility_source TEXT DEFAULT 'legacy');
 CREATE TABLE Users (id INTEGER PRIMARY KEY, display_name TEXT, email TEXT, url TEXT,
 type TEXT, avatar TEXT, "2fa" TEXT, label TEXT, password TEXT, createdAt TEXT, updatedAt TEXT);
 CREATE TABLE Counter (id INTEGER PRIMARY KEY, url TEXT);`;
const sqlValue = (value) =>
  value instanceof Date
    ? value.toISOString()
    : typeof value === 'boolean'
      ? Number(value)
      : (value ?? null);
const transport = (table) => {
  let where = {};
  let field = '*';
  let group, limit, order;
  let offset = 0;
  const query = {
    tableName: table,
    db() {
      return query;
    },
    lock() {
      return query;
    },
    async transaction(run) {
      db.exec('BEGIN');
      try {
        const result = await run();
        db.exec('COMMIT');
        return result;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    where(value) {
      where = value;
      return query;
    },
    field(value) {
      field = Array.isArray(value) ? value.map((key) => `\`${key}\``).join(',') : value;
      return query;
    },
    limit(start, size) {
      offset = start;
      limit = size;
      return query;
    },
    order(value) {
      order = value;
      return query;
    },
    group(value) {
      group = value;
      return query;
    },
    async select() {
      let sql = `SELECT ${field} FROM ${table}${parser.parseWhere(structuredClone(where))}`;
      if (group) sql += ` GROUP BY ${group.join(',')}`;
      if (order) sql += parser.parseOrder(order);
      if (limit != null) sql += ` LIMIT ${Number(limit)} OFFSET ${Number(offset)}`;
      return db
        .prepare(sql)
        .all()
        .map((row) => ({ ...row }));
    },
    async count() {
      return db
        .prepare(`SELECT COUNT(*) AS n FROM ${table}${parser.parseWhere(structuredClone(where))}`)
        .get().n;
    },
    async add(data) {
      const keys = Object.keys(data).filter((key) => data[key] !== undefined);
      return Number(
        db
          .prepare(
            `INSERT INTO ${table} (${keys.map((k) => `"${k}"`).join(',')}) VALUES (${keys
              .map(() => '?')
              .join(',')})`,
          )
          .run(...keys.map((key) => sqlValue(data[key]))).lastInsertRowid,
      );
    },
    async update(data) {
      const keys = Object.keys(data).filter((key) => data[key] !== undefined);
      db.prepare(
        `UPDATE ${table} SET ${keys
          .map((k) => `\`${k}\` = ?`)
          .join(',')}${parser.parseWhere(structuredClone(where))}`,
      ).run(...keys.map((k) => sqlValue(data[k])));
    },
    async delete() {
      db.exec(`DELETE FROM ${table}${parser.parseWhere(structuredClone(where))}`);
    },
  };
  return query;
};
const sideEffect = vi.fn();
const oauthUrl = 'https://oauth.test.invalid';
const originalFetch = globalThis.fetch;
const handler = main({
  storage: 'mysql',
  oauthUrl,
  disableRegion: true,
  disableUserAgent: true,
  preSave: sideEffect,
  postSave: sideEffect,
  preUpdate: sideEffect,
  postUpdate: sideEffect,
  customModel(name) {
    const Mysql = require('../src/service/storage/mysql.js');
    const model = new Mysql(name);
    model.model = transport;
    return model;
  },
});
const NotifyService = require('../src/service/notify.js');
const notifyRun = vi.spyOn(NotifyService.prototype, 'run').mockResolvedValue();
const AkismetService = require('../src/service/akismet.js');
const akismetCheck = vi.spyOn(AkismetService.prototype, 'check').mockResolvedValue(false);
let port, server;
const overrideConfig = (key, value) => {
  const previous = think.config(key) ?? false;
  think.config(key, value);
  return () => think.config(key, previous);
};
const headers = (id) => ({
  'Content-Type': 'application/json',
  ...(id ? { Authorization: `Bearer ${jwt.sign(String(id), process.env.JWT_TOKEN)}` } : {}),
});
const request = (path, id, method, body) =>
  originalFetch(`http://127.0.0.1:${port}${path}`, {
    method: method ?? 'GET',
    headers: headers(id),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const json = async (...args) => (await request(...args)).json();
const post = (id, extra = {}) =>
  json('/api/comment', id, 'POST', {
    url: '/post',
    comment: 'new secret',
    pid: 1,
    rid: 1,
    visibility: 'private',
    nick: 'A',
    mail: 'a@test.invalid',
    link: '',
    ...extra,
  });
describe('private reply access', () => {
  beforeAll(async () => {
    db.exec(schema);
    vi.stubGlobal('fetch', (url, options) =>
      String(url).startsWith(oauthUrl)
        ? Promise.resolve({ json: async () => ({ services: [] }) })
        : originalFetch(url, options),
    );
    server = http.createServer(handler);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    ({ port } = server.address());
  });
  beforeEach(() => {
    dashboard.saveComments({ enabled: true, allowAdmin: false });
    db.exec('DELETE FROM Comment; DELETE FROM Users;');
    for (const [id, type] of [
      [1, 'guest'],
      [2, 'guest'],
      [3, 'guest'],
      [4, 'administrator'],
      [5, 'banned'],
    ]) {
      db.prepare(
        'INSERT INTO Users (id,display_name,email,url,type,avatar) VALUES (?,?,?,?,?,?)',
      ).run(
        id,
        `user${id}`,
        `user${id}@test.invalid`,
        '',
        type,
        'https://example.invalid/avatar.png',
      );
    }
    const insert = db.prepare(
      'INSERT INTO Comment (id,user_id,comment,url,pid,rid,visibility,private_user_a,private_user_b,status,insertedAt,nick,mail,link,ua,ip) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    );
    insert.run(
      1,
      2,
      'public root',
      '/post',
      null,
      null,
      'public',
      null,
      null,
      'approved',
      '2026-01-01',
      'B',
      'b@test.invalid',
      '',
      '',
      '127.0.0.1',
    );
    insert.run(
      2,
      1,
      'PRIVATE_SENTINEL',
      '/post',
      1,
      1,
      'private',
      1,
      2,
      'approved',
      '2026-01-02',
      'A',
      'a@test.invalid',
      '',
      '',
      '127.0.0.1',
    );
    insert.run(
      3,
      null,
      'anonymous root',
      '/anon',
      null,
      null,
      'public',
      null,
      null,
      'approved',
      '2026-01-01',
      'anon',
      'a@test.invalid',
      '',
      '',
      '127.0.0.1',
    );
    sideEffect.mockClear();
    notifyRun.mockClear();
    akismetCheck.mockClear();
  });

  afterAll(async () => {
    await new Promise((resolve) => {
      server.close(resolve);
    });
    db.close();
    vi.unstubAllGlobals();
    notifyRun.mockRestore();
    akismetCheck.mockRestore();
    delete process.env.MYSQL_DB;
    delete process.env.JWT_TOKEN;
    delete process.env.IPQPS;
    delete process.env.REGION_SETTINGS_FILE;
    delete process.env.DASHBOARD_SETTINGS_FILE;
    fs.rmSync(regionDirectory, { recursive: true, force: true });
  });

  it.each([undefined, 3, 5])('hides content and existence from viewer %s', async (id) => {
    const response = await request('/api/comment?path=/post', id);
    expect(response.headers.get('cache-control')).toContain('no-store');
    const body = await response.json();
    expect(body.errno).toBe(0);
    expect(body.data.count).toBe(1);
    expect(body.data.data[0].children).toHaveLength(0);
    expect(JSON.stringify(body)).not.toContain('PRIVATE_SENTINEL');
    expect((await json('/api/comment?type=count&url=/post', id)).data).toStrictEqual([1]);
    expect(JSON.stringify(await json('/api/comment?type=recent&count=1', id))).not.toContain(
      'PRIVATE_SENTINEL',
    );
  });

  it('keeps private replies out of thread popularity for all viewers', async () => {
    db.exec(`
      UPDATE Comment SET "like"=200 WHERE id=2;
      UPDATE Comment SET url='/post', "like"=2 WHERE id=3;
    `);
    const ranking = async (viewer) => {
      const { data } = await json('/api/comment?path=/post&sortBy=like_desc', viewer);
      return data.data.map((item) => item.objectId);
    };
    for (const viewer of [undefined, 1, 3, 4]) {
      await expect(ranking(viewer)).resolves.toStrictEqual([3, 1]);
    }

    db.exec("UPDATE Comment SET visibility='public' WHERE id=2");
    await expect(ranking()).resolves.toStrictEqual([1, 3]);
  });

  it('keeps numeric IDs and profile access compatible across login and session reads', async () => {
    const { PasswordHash } = require('phpass');
    const password = 'unit-test-login';
    db.prepare('UPDATE Users SET password=? WHERE id=1').run(
      new PasswordHash().hashPassword(password),
    );
    const { data } = await json('/api/token', undefined, 'POST', {
      email: 'user1@test.invalid',
      password,
    });
    expect(data.password).toBeNull();
    expect(jwt.verify(data.token, process.env.JWT_TOKEN)).toBe('1');

    db.exec(`UPDATE Users SET "2fa"='secret' WHERE id=1`);
    const response = await originalFetch(`http://127.0.0.1:${port}/api/token`, {
      headers: { Authorization: `Bearer ${data.token}` },
    });
    expect((await response.json()).data).toMatchObject({ objectId: 1, '2fa': true });
    const adminList = await json('/api/user', 4);
    expect(adminList.data.data[0]).not.toHaveProperty('password');
    expect(adminList.data.data[0]).not.toHaveProperty('2fa');
    expect((await json('/api/user/4', 4, 'DELETE')).errno).not.toBe(0);
    expect(db.prepare('SELECT type FROM Users WHERE id=4').get().type).toBe('administrator');
  });

  it('honors dashboard SMTP settings for registration and password resets', async () => {
    const nodemailer = require('nodemailer');
    const sendMail = vi.fn(async () => ({}));
    const testTransport = nodemailer.createTransport({ jsonTransport: true });
    testTransport.sendMail = sendMail;
    const transport = vi.spyOn(nodemailer, 'createTransport').mockReturnValue(testTransport);
    const smtp = {
      useEnvironment: false,
      enabled: true,
      host: 'smtp.test.invalid',
      user: 'sender@test.invalid',
      senderName: 'Site',
      port: 465,
      secure: true,
    };
    const reset = (email) => json('/api/user/password', undefined, 'PUT', { email });
    vi.stubEnv('SERVER_URL', 'https://comments.test.invalid');
    try {
      dashboard.save('smtp', smtp);
      const registration = await json('/api/user', undefined, 'POST', {
        display_name: 'New user',
        email: 'new@test.invalid',
        password: 'registration-test',
      });
      expect(registration.data).toMatchObject({ verify: true });
      expect(sendMail.mock.calls[0][0].html).toMatch(/verification\?token=[0-9a-f]{24}&/u);
      expect((await reset('user1@test.invalid')).errno).toBe(0);
      expect(sendMail.mock.calls[1][0].from).toStrictEqual({ name: 'Site', address: smtp.user });
      expect(sendMail.mock.calls[1][0].html).toContain(
        'https://comments.test.invalid/ui/profile?token=',
      );
      expect((await reset('user5@test.invalid')).errno).not.toBe(0);
      dashboard.save('smtp', { ...smtp, enabled: false });
      expect((await reset('user1@test.invalid')).errno).not.toBe(0);
      expect(sendMail).toHaveBeenCalledTimes(2);
    } finally {
      dashboard.save('smtp', undefined);
      transport.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it('only sends the editable source to an author or administrator', async () => {
    for (const viewer of [undefined, 1, 3]) {
      const { data } = await json('/api/comment?path=/post', viewer);
      expect(data.data[0]).not.toHaveProperty('orig');
    }
    for (const viewer of [2, 4]) {
      const { data } = await json('/api/comment?path=/post', viewer);
      expect(data.data[0].orig).toBe('public root');
    }
  });

  it.each(['waiting', 'spam'])('does not return %s comments through likes', async (status) => {
    db.prepare('UPDATE Comment SET status=? WHERE id=1').run(status);
    for (const viewer of [undefined, 3]) {
      const response = await request('/api/comment/1', viewer, 'PUT', { like: true });
      expect(response.status).toBe(404);
    }
    expect(db.prepare('SELECT "like" AS likes FROM Comment WHERE id=1').get().likes).toBe(0);
  });

  it.each([1, 2, 4])('shows private replies to participant/admin %s', async (id) => {
    const body = await json('/api/comment?path=/post', id);
    expect(body.errno).toBe(0);
    expect(body.data.count).toBe(2);
    const [reply] = body.data.data[0].children;
    expect(reply.comment).toContain('PRIVATE_SENTINEL');
    expect(reply.visibility).toBe('private');
    expect(reply.canReply).toBe(id !== 4);
    expect(reply).not.toHaveProperty('private_user_a');
  });

  it.each([undefined, 1, 4])('rSS never includes private replies for %s', async (id) => {
    const response = await request('/api/comment/rss?path=/post', id);
    expect(response.status).toBe(200);
    await expect(response.text()).resolves.not.toContain('PRIVATE_SENTINEL');
  });

  it('closes all public comment reads while retaining admin maintenance and optional access', async () => {
    dashboard.saveComments({ enabled: false, allowAdmin: false });
    for (const id of [undefined, 1, 4]) {
      const list = await json('/api/comment?path=/post', id);
      expect(list.data.data).toStrictEqual([]);
      expect(list.data.count).toBe(0);
      expect(list.data.closed).toBe(true);
      expect((await json('/api/comment?type=recent', id)).data).toStrictEqual([]);
      expect((await json('/api/comment?type=count&url=/post', id)).data).toStrictEqual([0]);
      await expect((await request('/api/comment/rss', id)).text()).resolves.not.toContain('<item>');
      expect(
        (await request('/api/comment', id, 'POST', { url: '/post', comment: 'blocked' })).status,
      ).toBe(403);
    }
    expect((await json('/api/comment?type=list', 4)).data.data.length).toBeGreaterThan(0);
    expect((await request('/api/settings?section=comments')).status).toBe(401);
    expect((await request('/api/settings?section=comments', 1)).status).toBe(403);
    expect((await json('/api/settings?section=comments', 4)).data.enabled).toBe(false);
    dashboard.saveComments({ enabled: false, allowAdmin: true });
    expect((await json('/api/comment?path=/post', 4)).data.data.length).toBeGreaterThan(0);
    expect((await json('/api/comment?path=/post', 1)).data.data).toStrictEqual([]);
  });

  it('restricts region auditing and raw IP to administrators', async () => {
    for (const id of [undefined, 1, 5]) {
      expect(
        (await request('/api/comment?type=region-audit&path=/post', id)).status,
      ).toBeGreaterThanOrEqual(400);
    }
    db.prepare('UPDATE Comment SET ip = NULL WHERE id = 3').run();
    const audit = await json('/api/comment?type=region-audit', 4);
    expect(audit.errno).toBe(0);
    expect(audit.data.scanned).toBe(3);
    expect(audit.data.missingIP).toBe(1);
    expect(audit.data.nextPage).toBeNull();
    expect(JSON.stringify(audit)).not.toContain('127.0.0.1');
    for (const id of [undefined, 1]) {
      const comments = await json('/api/comment?path=/post', id);
      expect(comments.data.data[0]).not.toHaveProperty('ip');
    }
    const admin = await json('/api/comment?path=/post', 4);
    expect(admin.data.data[0].ip).toBe('127.0.0.1');
  });

  it('persists region settings for administrators and applies them to public reads', async () => {
    for (const id of [undefined, 1, 5]) {
      expect(
        (await request('/api/comment?type=region-settings', id)).status,
      ).toBeGreaterThanOrEqual(400);
      expect(
        (
          await request('/api/comment?type=region-settings', id, 'PUT', {
            level: 'city',
            country: true,
          })
        ).status,
      ).toBeGreaterThanOrEqual(400);
    }
    expect(
      (
        await json('/api/comment?type=region-settings', 4, 'PUT', {
          level: 'invalid',
          country: true,
        })
      ).errno,
    ).not.toBe(0);
    const saved = await json('/api/comment?type=region-settings', 4, 'PUT', {
      level: 'province',
      country: true,
    });
    expect(saved.errno).toBe(0);
    expect(JSON.parse(fs.readFileSync(process.env.REGION_SETTINGS_FILE, 'utf8'))).toStrictEqual({
      level: 'province',
      country: true,
    });
    expect((await json('/api/comment?type=region-settings', 4)).data).toMatchObject({
      level: 'province',
      country: true,
    });
    db.prepare('UPDATE Comment SET ip=? WHERE id=1').run('43.132.141.24');
    const listed = await json('/api/comment?path=/post');
    expect(listed.data.data[0].addr).toBe('中国 香港特别行政区');
    expect(listed.data.data[0]).not.toHaveProperty('ip');
    await json('/api/comment?type=region-settings', 4, 'PUT', { level: 'off', country: true });
    expect((await json('/api/comment?path=/post')).data.data[0]).not.toHaveProperty('addr');
    fs.unlinkSync(process.env.REGION_SETTINGS_FILE);
  });

  it('creates a fixed audience and skips outgoing hooks', async () => {
    const result = await post(1);
    expect(result.errno).toBe(0);
    const row = db.prepare('SELECT * FROM Comment WHERE id = ?').get(result.data.objectId);
    expect([row.private_user_a, row.private_user_b]).toStrictEqual([1, 2]);
    expect(row.visibility).toBe('private');
    expect(sideEffect).not.toHaveBeenCalled();
    expect(notifyRun).toHaveBeenCalledWith(
      expect.objectContaining({
        visibility: 'private',
        private_user_a: '1',
        private_user_b: '2',
        status: 'approved',
      }),
      expect.any(Object),
    );
    expect(result.data).not.toHaveProperty('private_user_a');
    expect(akismetCheck).not.toHaveBeenCalled();
  });

  it('inherits the audience for a continuation', async () => {
    const result = await post(2, { pid: 2, visibility: undefined });
    expect(result.errno).toBe(0);
    expect(result.data.visibility).toBe('private');
  });

  it('holds newly created private comments until moderation passes', async () => {
    const restoreAudit = overrideConfig('audit', true);
    try {
      const result = await post(1, { pid: undefined, rid: undefined });
      expect(result.errno).toBe(0);
      expect(result.data.status).toBe('waiting');
      expect(notifyRun).not.toHaveBeenCalled();
      await json(`/api/comment/${result.data.objectId}`, 4, 'PUT', { status: 'approved' });
      expect(notifyRun).toHaveBeenCalledTimes(1);
    } finally {
      restoreAudit();
    }
  });

  it('includes levels and account roles in recent comments without leaking private rows', async () => {
    const restoreLevels = overrideConfig('levels', [0, 2, 10]);
    try {
      db.exec("UPDATE Users SET type='administrator' WHERE id=2");
      const admin = await json('/api/comment?type=recent&count=10');
      const owner = admin.data.find((row) => row.objectId === 1);
      expect(owner.type).toBe('administrator');
      expect(owner.level).toBeTypeOf('number');
      db.exec("UPDATE Users SET type='guest' WHERE id=2");
      const guest = await json('/api/comment?type=recent&count=10');
      expect(guest.data.find((row) => row.objectId === 1).level).toBeTypeOf('number');
      expect(JSON.stringify(guest)).not.toContain('PRIVATE_SENTINEL');
    } finally {
      restoreLevels();
    }
  });

  it.each([
    [undefined, {}],
    [3, { pid: 2 }],
    [4, { pid: 2 }],
    [1, { pid: 3, rid: 3, url: '/anon' }],
    [1, { pid: 2, visibility: 'public' }],
    [1, { pid: 1, rid: 3 }],
    [1, { pid: 1, url: '/wrong' }],
    [1, { user_id: 2 }],
    [1, { private_user_a: 3 }],
    [4, { pid: 3, rid: 3, url: '/anon' }],
    [undefined, { pid: undefined, rid: undefined }],
    [5, { pid: undefined, rid: undefined }],
  ])('rejects invalid private creation %#', async (id, extra) => {
    const result = await post(id, extra);
    expect([400, 401, 403, 404]).toContain(result.errno);
    expect(db.prepare('SELECT COUNT(*) AS n FROM Comment').get().n).toBe(3);
  });

  it('creates administrator-only roots without a recipient and preserves that scope in replies', async () => {
    db.exec(
      "INSERT INTO Users (id,display_name,email,type) VALUES (6,'other admin','admin6@test.invalid','administrator')",
    );
    const result = await post(4, { pid: undefined, rid: undefined, comment: 'ADMIN_ONLY_ROOT' });
    expect(result.errno).toBe(0);
    const rootId = result.data.objectId;
    const row = db.prepare('SELECT * FROM Comment WHERE id=?').get(rootId);
    expect(row).toMatchObject({
      visibility: 'private',
      private_user_a: null,
      private_user_b: null,
    });
    for (const id of [4, 6]) {
      const list = await json('/api/comment?path=/post', id);
      const root = list.data.data.find((comment) => comment.objectId === rootId);
      expect(root).toMatchObject({ canReply: true, canPrivateReply: true });
    }
    const reply = await post(6, {
      pid: rootId,
      rid: rootId,
      visibility: undefined,
      comment: 'ADMIN_ONLY_REPLY',
    });
    expect(reply.errno).toBe(0);
    expect(reply.data.visibility).toBe('private');
    expect((await post(4, { pid: rootId, rid: rootId, visibility: 'public' })).errno).not.toBe(0);
    // Losing the role must also revoke access for the original author.
    db.exec("UPDATE Users SET type='guest' WHERE id=4");
    for (const [id, visibleCount] of [
      [undefined, 1],
      [1, 2],
      [2, 2],
      [3, 1],
      [4, 1],
      [5, 1],
    ]) {
      const list = await json('/api/comment?path=/post', id);
      expect(JSON.stringify(list)).not.toContain('ADMIN_ONLY_');
      expect(list.data.count).toBe(visibleCount);
      expect(JSON.stringify(await json('/api/comment?type=recent', id))).not.toContain(
        'ADMIN_ONLY_',
      );
      expect((await post(id, { pid: rootId, rid: rootId })).errno).not.toBe(0);
      expect(
        (await json(`/api/comment/${rootId}`, id, 'PUT', { comment: 'changed' })).errno,
      ).not.toBe(0);
    }
    await expect((await request('/api/comment/rss?path=/post', 6)).text()).resolves.not.toContain(
      'ADMIN_ONLY_',
    );
    expect(sideEffect).not.toHaveBeenCalled();
    expect(notifyRun).not.toHaveBeenCalled();
  });

  it.each(['approved', 'waiting', 'spam'])(
    'lets administrators privately reply to an account-owned %s comment',
    async (status) => {
      db.prepare('UPDATE Comment SET status=? WHERE id=1').run(status);
      const list = await json('/api/comment?type=list', 4);
      expect(list.data.data.find((comment) => Number(comment.objectId) === 1).canPrivateReply).toBe(
        true,
      );
      const result = await post(4, { comment: 'ADMIN_TO_USER' });
      expect(result.errno).toBe(0);
      const row = db.prepare('SELECT * FROM Comment WHERE id=?').get(result.data.objectId);
      expect([row.private_user_a, row.private_user_b]).toStrictEqual([4, 2]);
      // The original comment may be moderated; verify the complete conversation once approved.
      db.prepare("UPDATE Comment SET status='approved' WHERE id=1").run();
      for (const id of [2, 4]) {
        expect(JSON.stringify(await json('/api/comment?path=/post', id))).toContain(
          'ADMIN_TO_USER',
        );
      }
      for (const id of [undefined, 1, 3]) {
        expect(JSON.stringify(await json('/api/comment?path=/post', id))).not.toContain(
          'ADMIN_TO_USER',
        );
      }
      // Keep the in-memory SQL date representation out of the rate-limit comparison.
      db.exec("UPDATE Comment SET insertedAt='2026-01-01'");
      expect(
        (await post(2, { pid: result.data.objectId, rid: 1, visibility: undefined })).errno,
      ).toBe(0);
      expect(notifyRun).toHaveBeenCalledTimes(2);
    },
  );

  it('creates a private root addressed to the administrator and preserves its audience', async () => {
    const result = await post(1, { pid: undefined, rid: undefined });
    expect(result.errno).toBe(0);
    const rootId = result.data.objectId;
    const row = db.prepare('SELECT * FROM Comment WHERE id=?').get(rootId);
    expect(Number(row.private_user_a)).toBe(1);
    expect(Number(row.private_user_b)).toBe(4);
    for (const id of [undefined, 2, 3]) {
      expect(JSON.stringify(await json('/api/comment?path=/post', id))).not.toContain('new secret');
    }
    const reply = await post(4, { pid: rootId, rid: rootId, visibility: undefined });
    expect(reply.errno).toBe(0);
    expect(reply.data.visibility).toBe('private');
    expect((await post(3, { pid: rootId, rid: rootId })).errno).not.toBe(0);
    expect((await post(1, { pid: rootId, rid: rootId, visibility: 'public' })).errno).not.toBe(0);
    expect(sideEffect).not.toHaveBeenCalled();
  });

  it.each([undefined, 3, 5])('blocks direct edits and likes for %s', async (id) => {
    for (const body of [{ comment: 'stolen' }, { like: true }]) {
      expect((await json('/api/comment/2', id, 'PUT', body)).errno).toBe(404);
    }
  });

  it('allows author editing but keeps audience immutable even for administrators', async () => {
    expect((await json('/api/comment/2', 1, 'PUT', { comment: 'edited secret' })).errno).toBe(0);
    expect(sideEffect).not.toHaveBeenCalled();
    expect((await json('/api/comment/2', 4, 'PUT', { visibility: 'public' })).errno).not.toBe(0);
    expect(
      (await json('/api/db?table=Comment&objectId=2', 4, 'PUT', { visibility: 'public' })).errno,
    ).not.toBe(0);
    expect((await json('/api/comment/2', 2, 'PUT', { comment: 'recipient edit' })).errno).not.toBe(
      0,
    );
  });

  it('checks both accounts and moderation state before accepting a private reply', async () => {
    db.exec("UPDATE Users SET type = 'banned' WHERE id = 2");
    expect((await post(1)).errno).toBe(400);
    db.exec(
      "UPDATE Users SET type = 'guest' WHERE id = 2; UPDATE Comment SET status = 'waiting' WHERE id = 1",
    );
    expect((await post(1)).errno).toBe(400);
  });

  it('allows admin moderation without publishing the audience', async () => {
    const result = await json('/api/comment/2', 4, 'PUT', { status: 'waiting' });
    expect(result.errno).toBe(0);
    expect(result.data.visibility).toBe('private');
    expect(
      (await json('/api/comment?type=list', 4)).data.data.some((c) => c.visibility === 'private'),
    ).toBe(true);
    expect((await json('/api/comment?type=list', 3)).errno).not.toBe(0);
  });

  it.each([
    { kind: 'reply', parentId: 1, recipient: 2, hasParent: true },
    { kind: 'root', parentId: null, recipient: 4, hasParent: false },
  ])('notifies a private $kind only on approval', async ({ parentId, recipient, hasParent }) => {
    db.prepare("UPDATE Comment SET status='waiting',pid=?,rid=?,private_user_b=? WHERE id=2").run(
      parentId,
      parentId,
      recipient,
    );
    await json('/api/comment/2', 4, 'PUT', { comment: 'edited pending comment' });
    expect(notifyRun).not.toHaveBeenCalled();
    const result = await json('/api/comment/2', 4, 'PUT', { status: 'approved' });
    expect(result.errno).toBe(0);
    expect(result.data).not.toHaveProperty('private_user_a');
    expect(notifyRun).toHaveBeenCalledTimes(1);
    expect(notifyRun.mock.calls[0][0]).toMatchObject({
      visibility: 'private',
      status: 'approved',
      private_user_a: 1,
      private_user_b: recipient,
    });
    expect(Boolean(notifyRun.mock.calls[0][1])).toBe(hasParent);
    await json('/api/comment/2', 4, 'PUT', { status: 'approved' });
    await json('/api/comment/2', 4, 'PUT', { like: true });
    expect(notifyRun).toHaveBeenCalledTimes(1);
  });

  it('exports private rows only to administrators and refuses lossy online restore', async () => {
    expect((await json('/api/db', 3)).errno).toBe(403);
    const response = await request('/api/db', 4);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect((await response.json()).data.data.Comment.some((c) => c.visibility === 'private')).toBe(
      true,
    );
    expect(
      (
        await json('/api/db?table=Comment', 4, 'POST', {
          visibility: 'private',
          private_user_a: 1,
          private_user_b: 2,
        })
      ).errno,
    ).toBe(400);
  });

  it('hides grouped counts, rankings and recent results before pagination', async () => {
    expect((await json('/api/comment?type=count&url=/post&url=/anon', 3)).data).toStrictEqual([
      1, 1,
    ]);
    const recent = await json('/api/comment?type=recent&count=1', 3);
    expect(recent.errno).toBe(0);
    expect(recent.data).toHaveLength(1);
    expect(recent.data[0].visibility).toBe('public');
    for (const viewer of [1, 2, 3]) {
      const ranks = await json('/api/user?type=count&pageSize=10', viewer);
      expect(ranks.errno).toBe(0);
      expect(ranks.data.reduce((sum, user) => sum + user.count, 0)).toBe(2);
    }
  });

  it('does not allow third parties to delete private comments', async () => {
    expect((await json('/api/comment/2', 3, 'DELETE')).errno).toBe(403);
    expect(db.prepare('SELECT id FROM Comment WHERE id = 2').get()).toBeDefined();
    expect((await json('/api/comment/2', 1, 'DELETE')).errno).toBe(0);
    expect(db.prepare('SELECT id FROM Comment WHERE id = 2').get()).toBeUndefined();
  });

  it('never interpolates a malformed identity into the SQL audience predicate', () => {
    const { readPredicate } = require('../src/service/comment-privacy.js');
    expect(readPredicate({ objectId: "1' OR 1=1 --", type: 'guest' })).toBe(
      "`visibility` = 'public'",
    );
  });

  it('allows the author to publish a self-private leaf and saves content atomically', async () => {
    db.exec("UPDATE Comment SET visibility_source='author' WHERE id=2");
    const policy = await json('/api/comment/2?type=visibility', 1);
    expect(policy.data.public.allowed).toBe(true);
    const result = await json('/api/comment/2', 1, 'PUT', {
      visibility: 'public',
      visibilityRevision: policy.data.revision,
      comment: 'Now public',
    });
    expect(result.errno).toBe(0);
    expect(result.data.visibility).toBe('public');
    expect(
      db.prepare('SELECT private_user_a,private_user_b,comment FROM Comment WHERE id=2').get(),
    ).toMatchObject({ private_user_a: null, private_user_b: null, comment: 'Now public' });
    expect(sideEffect).not.toHaveBeenCalled();
    expect(notifyRun).not.toHaveBeenCalled();
  });

  it('blocks unknown-origin and administrator-imposed privacy and other people’s private messages', async () => {
    for (const source of ['legacy', 'admin']) {
      db.prepare('UPDATE Comment SET visibility_source=? WHERE id=2').run(source);
      const policy = await json('/api/comment/2?type=visibility', 1);
      expect(policy.data.public.reason).toBe('visibilityOrigin');
      expect(
        (
          await json('/api/comment/2', 1, 'PUT', {
            visibility: 'public',
            visibilityRevision: policy.data.revision,
            comment: 'must not save',
          })
        ).errno,
      ).toBe(403);
    }
    db.exec("UPDATE Comment SET visibility_source='author' WHERE id=2");
    const admin = await json('/api/comment/2?type=visibility', 4);
    expect(admin.data.public.reason).toBe('visibilityOther');
    expect(
      (
        await json('/api/comment/2', 4, 'PUT', {
          visibility: 'public',
          visibilityRevision: admin.data.revision,
        })
      ).errno,
    ).toBe(403);
    expect(db.prepare('SELECT comment FROM Comment WHERE id=2').get().comment).toBe(
      'PRIVATE_SENTINEL',
    );
  });

  it('rechecks newly added hidden replies at submission and leaves content unchanged', async () => {
    db.exec("UPDATE Comment SET visibility_source='author' WHERE id=2");
    const policy = await json('/api/comment/2?type=visibility', 1);
    expect(policy.data.public.allowed).toBe(true);
    await post(2, { pid: 2, rid: 1, visibility: 'private' });
    db.exec("UPDATE Comment SET status='spam' WHERE pid=2");
    const result = await json('/api/comment/2', 1, 'PUT', {
      visibility: 'public',
      visibilityRevision: policy.data.revision,
      comment: 'must not save',
    });
    expect(result.errno).toBe(403);
    expect(result.errmsg).toBe('visibilityReplies');
    expect(db.prepare('SELECT comment,visibility FROM Comment WHERE id=2').get()).toMatchObject({
      comment: 'PRIVATE_SENTINEL',
      visibility: 'private',
    });
  });

  it('never publishes a leaf whose parent/root is private', async () => {
    const reply = await post(2, { pid: 2, rid: 1 });
    const policy = await json(`/api/comment/${reply.data.objectId}?type=visibility`, 2);
    expect(policy.data.public.reason).toBe('visibilityParent');
  });

  it('rejects stale revisions and forged provenance or audience', async () => {
    db.exec("UPDATE Comment SET visibility_source='author' WHERE id=2");
    const policy = await json('/api/comment/2?type=visibility', 1);
    await json('/api/comment/2', 1, 'PUT', { comment: 'new version' });
    expect(
      (
        await json('/api/comment/2', 1, 'PUT', {
          visibility: 'public',
          visibilityRevision: policy.data.revision,
        })
      ).errno,
    ).toBe(409);
    expect((await json('/api/comment/2', 4, 'PUT', { visibility_source: 'author' })).errno).toBe(
      400,
    );
    expect((await json('/api/comment/2', 4, 'PUT', { private_user_a: 3 })).errno).toBe(400);
    expect((await json('/api/comment/2?type=visibility', 3)).errno).not.toBe(0);
    expect((await json('/api/comment/2?type=visibility')).errno).not.toBe(0);
  });

  it('lets an administrator privatize another author’s leaf without becoming its author', async () => {
    db.exec('DELETE FROM Comment WHERE id=2');
    const policy = await json('/api/comment/1?type=visibility', 4);
    expect(policy.data.private.allowed).toBe(true);
    const result = await json('/api/comment/1', 4, 'PUT', {
      visibility: 'private',
      visibilityRevision: policy.data.revision,
    });
    expect(result.errno).toBe(0);
    expect(
      db
        .prepare(
          'SELECT user_id,private_user_a,private_user_b,visibility_source FROM Comment WHERE id=1',
        )
        .get(),
    ).toMatchObject({
      user_id: 2,
      private_user_a: 2,
      private_user_b: 4,
      visibility_source: 'admin',
    });
    expect((await json('/api/comment/1?type=visibility', 2)).data.public.reason).toBe(
      'visibilityOrigin',
    );
    expect((await json('/api/comment/3?type=visibility', 4)).data.private.reason).toBe(
      'visibilityAudience',
    );
  });
});
