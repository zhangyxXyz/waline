/**
 * The MIT License (MIT)
 *
 * Copyright (c) egoist [0x142857@gmail.com](mailto:0x142857@gmail.com) (https://egoistian.com)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
 * associated documentation files (the "Software"), to deal in the Software without restriction,
 * including without limitation the rights to use, copy, modify, merge, publish, distribute,
 * sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or
 * substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
 * NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
 * NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
 * DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
 */

const WORD_REGEXP =
  /[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF\u3040-\u309F\uAC00-\uD7AF\u0400-\u04FF]+|\w+/u;
const LEFT_ANGLE_REGEXP = /</u;
const LINE_COMMENT_REGEXP = /(?:^|\s)\/\/(.+?)$/gmu;
const BLOCK_COMMENT_REGEXP = /\/\*([\S\s]*?)\*\//gmu;
const REGEXP = new RegExp(
  `(${WORD_REGEXP.source}|${LEFT_ANGLE_REGEXP.source})|((?:${LINE_COMMENT_REGEXP.source})|(?:${BLOCK_COMMENT_REGEXP.source}))`,
  'gmiu',
);

// Reuse the bundled Prism theme; preview sanitization removes inline styles.
const TOKEN_CLASSES = ['string', 'function', 'number', 'keyword', 'tag', 'property'];

export const defaultHighlighter = (input: string): string => {
  const tokens = new Map<string, string>();

  return input.replaceAll(REGEXP, (_match, word: string, comment: string) => {
    if (comment) {
      const text = comment.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
      return `<span class="token comment">${text}</span>`;
    }

    if (word === '<') return '&lt;';

    const token = tokens.get(word) ?? TOKEN_CLASSES[tokens.size % TOKEN_CLASSES.length];
    tokens.set(word, token);
    return `<span class="token ${token}">${word}</span>`;
  });
};
