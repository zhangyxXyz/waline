// @vitest-environment jsdom
import { ScriptTarget, transpileModule } from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { computed, reactive, ref } from 'vue';

import source from '../src/components/CommentBox.vue?raw';
import { defaultHighlighter } from '../src/config/highlighter.js';
import { parseMarkdown } from '../src/utils/markdown.js';

const code = transpileModule(
  source.slice(
    source.indexOf('const canPreview ='),
    source.indexOf('const updatePreviewDebounced ='),
  ),
  { compilerOptions: { target: ScriptTarget.ES2022 } },
).outputText;

describe('comment preview', () => {
  it('only renders visible previews for new comments or edits by their signed-in author', () => {
    const parse = vi.fn<() => string>(() => 'Preview');
    const bindings = {
      computed,
      props: reactive<{ edit: { user_id?: number } | null }>({ edit: { user_id: 1 } }),
      userInfo: ref({ type: 'administrator', token: 'session', objectId: 2 }),
      showPreview: ref(true),
      previewText: ref('Old preview'),
      unmounted: false,
      config: ref({}),
      emoji: ref({ map: {} }),
      parseMarkdown: parse,
    };
    // Run the same guard as the editor without a browser account or a live comment.
    // oxlint-disable-next-line no-new-func, typescript/no-implied-eval, typescript/no-unsafe-call
    const preview = new Function(...Object.keys(bindings), `${code}; return updatePreview;`)(
      ...Object.values(bindings),
    ) as (text: string) => void;
    preview('Other author');
    expect(parse).not.toHaveBeenCalled();
    expect(bindings.previewText.value).toBe('');
    bindings.showPreview.value = false;
    bindings.userInfo.value.objectId = 1;
    preview('Hidden');
    expect(parse).not.toHaveBeenCalled();
    bindings.showPreview.value = true;
    preview('Own comment');
    expect(bindings.previewText.value).toBe('Preview');
    bindings.userInfo.value.token = '';
    preview('Logged out');
    expect(parse).toHaveBeenCalledTimes(1);
    expect(bindings.previewText.value).toBe('');
    bindings.props.edit = {};
    preview('Guest edit');
    expect(parse).toHaveBeenCalledTimes(1);
    bindings.props.edit = null;
    preview('New comment');
    expect(parse).toHaveBeenCalledTimes(2);
  });

  it('sanitizes the final Markdown, emoji and extension output together', () => {
    const html = parseMarkdown(
      '**hello** :smile: $x$ <img src="/image" onerror="invalid"> <style>body{color:red}</style>',
      {
        emojiMap: { smile: '/smile.png' },
        highlighter: null,
        texRenderer: () => '<math><mi>x</mi></math><input>',
      },
    );
    const preview = document.createElement('div');
    preview.innerHTML = html;
    expect(preview.querySelector('strong')?.textContent).toBe('hello');
    expect(preview.querySelector('.wl-emoji')?.getAttribute('src')).toBe('/smile.png');
    expect(preview.querySelector('math mi')?.textContent).toBe('x');
    expect(preview.querySelector('[onerror], style, input')).toBeNull();
  });

  it('keeps highlighting and literal code comments without inline styles', () => {
    const html = parseMarkdown('~~~js\nconst x = 1 // <b>example</b>\n~~~', {
      emojiMap: {},
      highlighter: defaultHighlighter,
      texRenderer: null,
    });
    const preview = document.createElement('div');
    preview.innerHTML = html;
    expect(preview.querySelector('code .token')?.textContent).toBe('const');
    expect(preview.querySelector('.token.comment')?.textContent).toContain('<b>example</b>');
    expect(preview.querySelector('b, [style]')).toBeNull();
  });
});
