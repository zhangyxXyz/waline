// @vitest-environment jsdom

import { createInstance } from 'i18next';
import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it } from 'vitest';

import LanguageSwitcher from '../src/components/LanguageSwitcher.jsx';
import resources, { LANGUAGE_OPTIONS } from '../src/locales/index.js';

const render = ({ onTestFinished }) => {
  const i18n = createInstance();
  i18n.init({ resources, lng: 'en-GB', defaultNS: 'translations', keySeparator: false });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  onTestFinished(() => {
    root.unmount();
    host.remove();
  });
  flushSync(() =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <LanguageSwitcher />
      </I18nextProvider>,
    ),
  );
  return { trigger: host.querySelector('button'), i18n };
};

const press = (key) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  flushSync(() => document.activeElement.dispatchEvent(event));
  return event;
};

describe('dashboard language switcher', () => {
  it('uses the resolved locale, focuses its option, and commits only on selection', (context) => {
    const { trigger, i18n } = render(context);
    expect(trigger.textContent).toBe('English');
    flushSync(() => trigger.click());
    const options = document.querySelectorAll('[role="menuitemradio"]');
    expect(options).toHaveLength(LANGUAGE_OPTIONS.length);
    expect(document.activeElement.textContent).toBe('English');
    expect(document.activeElement.getAttribute('aria-checked')).toBe('true');
    press('p');
    expect(document.activeElement.textContent).toBe('Português (Brasil)');
    expect(i18n.language).toBe('en-GB');
    flushSync(() => document.activeElement.click());
    expect(i18n.language).toBe('pt-BR');
    expect(document.activeElement).toBe(trigger);
  });

  it('supports keyboard navigation, wrapping and Escape without changing language', (context) => {
    const { trigger, i18n } = render(context);
    trigger.focus();
    press('ArrowDown');
    press('Home');
    expect(document.activeElement.textContent).toBe('中文简体');
    press('ArrowUp');
    expect(document.activeElement.textContent).toBe('Tiếng Việt');
    press('ArrowDown');
    expect(document.activeElement.textContent).toBe('中文简体');
    press('End');
    expect(document.activeElement.textContent).toBe('Tiếng Việt');
    press('Escape');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    expect(i18n.language).toBe('en-GB');
  });

  it('dismisses on Tab or outside pointer interaction without trapping focus', (context) => {
    const { trigger, i18n } = render(context);
    flushSync(() => trigger.click());
    expect(press('Tab').defaultPrevented).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    flushSync(() => trigger.click());
    flushSync(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(i18n.language).toBe('en-GB');
  });
});
