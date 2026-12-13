import { readFileSync } from 'node:fs';

import type { VisibilityPolicy, WalineCommentData } from '@waline/api';
import { describe, expect, it } from 'vitest';
import type { Ref } from 'vue';
import { compile, createSSRApp, ref, computed, watch, toRef, reactive } from 'vue';
import { renderToString } from 'vue/server-renderer';

import { runComponentScript } from './runComponentScript.js';

// Render the actual client control, independently of any theme or live account.
const source = readFileSync(new URL('../src/components/CommentBox.vue', import.meta.url), 'utf8');
const control = /<label\s+v-if="[\s\S]*?class="wl-private-reply"[\s\S]*?<\/label>/u.exec(
  source,
)?.[0];
if (!control) throw new Error('Private comment control not found');
const render = compile(control);

const renderControl = (overrides = {}): Promise<string> =>
  renderToString(
    createSSRApp({
      render,
      setup: () => ({
        replyId: undefined,
        canPrivateReply: false,
        edit: null,
        isPrivate: false,
        privateBlockedReason: '',
        visibilityMessage: (reason: string): string => reason,
        onPrivateClick: (): void => {},
        userInfo: { token: 'test-session', type: 'guest' },
        privateChoice: false,
        privateReply: false,
        locale: {
          privateReply: 'Private message',
          privateReplyHint: 'Participants only',
          privateAdminHint: 'Administrators only',
        },
        ...overrides,
      }),
    }),
  );

const privateScript = source.slice(
  source.indexOf('const privateSelected ='),
  source.indexOf('const userMeta ='),
);

interface PrivateControls {
  editor: Ref<string>;
  privateChoice: Ref<boolean>;
  visibilityPolicy: Ref<Pick<VisibilityPolicy, 'public' | 'private'>>;
  onPrivateClick: (event: Pick<MouseEvent, 'preventDefault'>) => void;
}

const controlsWith = (bindings: Record<string, unknown>): PrivateControls =>
  runComponentScript(
    privateScript,
    {
      ref,
      computed,
      watch,
      toRef,
      userInfo: ref({ token: '' }),
      getVisibilityPolicy: (): Promise<never> => Promise.reject(new Error('No network expected')),
      ...bindings,
    },
    '{ editor, privateChoice, visibilityPolicy, onPrivateClick }',
  ) as PrivateControls;

describe('private comment entry', () => {
  it('keeps one root draft when toggling privacy, persisting only its public version', () => {
    const draft = reactive({
      text: 'typed before locking',
      privateSelected: false,
      visibility: 'public',
    });
    const saved = ref('typed before locking');
    const controls = controlsWith({
      props: {},
      config: ref({ serverURL: 'https://example.invalid', locale: {} }),
      privateDraft: toRef(draft, 'text'),
      savedEditor: saved,
      draft,
      notify: (): void => {},
    });
    controls.privateChoice.value = true;
    expect(controls.editor.value).toBe('typed before locking');
    expect(saved.value).toBe('');
    controls.editor.value += ' and edited privately';
    expect(saved.value).toBe('');
    controls.privateChoice.value = false;
    expect(controls.editor.value).toBe('typed before locking and edited privately');
    expect(saved.value).toBe(controls.editor.value);
    controls.privateChoice.value = true;
    expect(controls.editor.value).toBe('typed before locking and edited privately');
    expect(saved.value).toBe('');
  });

  it('blocks forbidden local toggles with a reason and never persists an edit draft when unlocked', () => {
    const alerts: string[] = [];
    const saved = ref('existing public draft');
    const controls = controlsWith({
      props: { edit: { visibility: 'private', objectId: 2 } },
      config: ref({
        serverURL: 'https://example.invalid',
        locale: { visibilityOrigin: 'Cannot publish' },
      }),
      privateDraft: ref('secret draft'),
      savedEditor: saved,
      notify: (message: string): number => alerts.push(message),
      draft: reactive({ privateSelected: false, visibility: 'private' }),
    });
    controls.visibilityPolicy.value = {
      public: { allowed: false, reason: 'visibilityOrigin' },
      private: { allowed: false, reason: 'visibilityReplies' },
    };
    let prevented = false;
    controls.onPrivateClick({
      preventDefault: () => {
        prevented = true;
      },
    });
    controls.privateChoice.value = false;
    expect(prevented).toBe(true);
    expect(alerts).toStrictEqual(['Cannot publish']);
    expect(controls.privateChoice.value).toBe(true);
    controls.visibilityPolicy.value = {
      public: { allowed: true, reason: '' },
      private: { allowed: false, reason: 'visibilityReplies' },
    };
    controls.privateChoice.value = false;
    expect(controls.editor.value).toBe('secret draft');
    controls.editor.value = 'edited secret';
    expect(saved.value).toBe('existing public draft');
    controls.privateChoice.value = true;
    expect(controls.privateChoice.value).toBe(true);
    expect(controls.editor.value).toBe('edited secret');
  });

  it.each([
    { replyId: undefined, rootId: undefined },
    { replyId: 2, rootId: 1 },
  ])('submits the private audience with target $replyId', async (props) => {
    // Execute the real payload preparation, stopping before network submission.
    const start = source.indexOf('const submitComment = async');
    const end = source.indexOf('  isSubmitting.value = true;', start);
    const code = `${source.slice(start, end)}return comment; };`;
    const bindings = {
      userInfo: { value: { token: 'session', display_name: 'User', email: 'user@example.test' } },
      config: { value: { path: '/post', requiredMeta: [] } },
      content: { value: 'Private message' },
      editor: { value: 'Private message' },
      isSubmitting: { value: false },
      userMeta: { value: {} },
      props,
      syncUserMeta: (): void => {},
      isWordNumberLegal: { value: true },
      parseEmoji: (value: string): string => value,
      emoji: { value: { map: {} } },
      isPrivate: { value: true },
    };
    const submit = runComponentScript(
      code,
      bindings,
      'submitComment',
    ) as () => Promise<WalineCommentData>;
    const payload = await submit();
    expect(payload.visibility).toBe('private');
    expect(payload.pid).toBe(props.replyId);
  });

  it('offers a top-level private message to a signed-in user without a reply target', async () => {
    await expect(renderControl()).resolves.toContain('type="checkbox"');
  });

  it('hides the control before login', async () => {
    await expect(renderControl({ userInfo: { token: '', type: 'guest' } })).resolves.not.toContain(
      'type="checkbox"',
    );
  });

  it('offers administrators a private root and private replies to account-owned comments', async () => {
    const userInfo = { token: 'admin', type: 'administrator' };
    const root = await renderControl({ userInfo });
    expect(root).toContain('type="checkbox"');
    expect(root).toContain('Administrators only');
    const reply = await renderControl({ userInfo, replyId: 1, canPrivateReply: true });
    expect(reply).toContain('type="checkbox"');
    expect(reply).toContain('Participants only');
  });

  it('requires server permission when replying to an existing comment', async () => {
    await expect(renderControl({ replyId: 1 })).resolves.not.toContain('type="checkbox"');
    await expect(renderControl({ replyId: 1, canPrivateReply: true })).resolves.toContain(
      'type="checkbox"',
    );
  });

  it('keeps an existing private conversation checked and locked', async () => {
    const html = await renderControl({
      replyId: 1,
      canPrivateReply: true,
      privateReply: true,
      privateChoice: true,
      privateBlockedReason: 'visibilityParent',
    });
    expect(html).toContain(' checked');
    expect(html).toContain('aria-disabled="true"');
  });

  it('shows the visibility control for a public edit', async () => {
    await expect(renderControl({ edit: { visibility: 'public' } })).resolves.toContain(
      'type="checkbox"',
    );
  });

  it.each(['guest', 'administrator'])(
    'shows a checked, disabled lock when a %s edits a private message',
    async (type) => {
      const html = await renderControl({
        edit: { visibility: 'private' },
        isPrivate: true,
        privateChoice: true,
        privateBlockedReason: 'visibilityOrigin',
        userInfo: { token: 'test-session', type },
      });
      expect(html).toContain('type="checkbox"');
      expect(html).toContain(' checked');
      expect(html).toContain('aria-disabled="true"');
    },
  );
});
