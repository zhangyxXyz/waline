import React, { useId, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { LANGUAGE_OPTIONS } from '../locales/index.js';
import { useDropdown } from '../utils/useDropdown.js';

import '../style/language.css';

const optionCount = LANGUAGE_OPTIONS.length;

const nextIndex = (key, index) => {
  if (key === 'ArrowDown') return (index + 1) % optionCount;
  if (key === 'ArrowUp') return (index + optionCount - 1) % optionCount;
  if (key === 'Home') return 0;
  if (key === 'End') return optionCount - 1;
  if (key.length !== 1 || key === ' ') return -1;
  for (let offset = 1; offset <= optionCount; offset++) {
    const next = (index + offset) % optionCount;
    if (LANGUAGE_OPTIONS[next].label.toLowerCase().startsWith(key.toLowerCase())) return next;
  }
  return -1;
};

export default function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language;
  const selected =
    LANGUAGE_OPTIONS.find((item) => item.alias.includes(language)) ?? LANGUAGE_OPTIONS[0];
  const title = t('management.language');
  const { open, setOpen, groupRef, toggleRef } = useDropdown();
  const menu = useRef(null);
  const menuId = useId();

  useLayoutEffect(() => {
    if (!open) return;
    const button = toggleRef.current;
    const panel = menu.current;
    const position = () => {
      const { right, bottom } = button.getBoundingClientRect();
      // Keep the menu aligned to the button unless it would cross the left edge.
      panel.style.right = `${Math.min(0, right - panel.offsetWidth - 10)}px`;
      panel.style.maxHeight = `calc(100dvh - ${bottom + 16}px)`;
    };
    position();
    panel.querySelector('[aria-checked="true"]').focus();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [open, toggleRef]);

  const close = () => {
    setOpen(false);
    toggleRef.current.focus();
  };
  const navigate = (event, index) => {
    if (event.key === 'Tab') {
      close();
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const next = nextIndex(event.key, index);
    if (next !== -1) {
      event.preventDefault();
      menu.current.children[next].focus();
    }
  };

  return (
    <div className="waline-language" ref={groupRef}>
      <button
        type="button"
        className="waline-language-trigger"
        ref={toggleRef}
        title={title}
        aria-label={`${title} · ${selected.label}`}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" strokeWidth="1.7">
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18" />
        </svg>
        <span>{selected.label}</span>
        <svg className="waline-language-chevron" aria-hidden="true" viewBox="0 0 16 16">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div ref={menu} id={menuId} role="menu" aria-label={title} className="waline-language-menu">
          {LANGUAGE_OPTIONS.map(({ value, label }, index) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              lang={value === 'jp' ? 'ja' : value}
              aria-checked={selected.value === value}
              tabIndex={-1}
              onKeyDown={(event) => navigate(event, index)}
              onClick={() => {
                close();
                if (value !== selected.value) i18n.changeLanguage(value);
              }}
            >
              {label}
              {selected.value === value && (
                <svg aria-hidden="true" viewBox="0 0 16 16">
                  <path d="m3 8 3.5 3.5L13 5" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
