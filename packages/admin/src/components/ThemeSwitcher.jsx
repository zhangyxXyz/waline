import React, { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { themeModes } from '../utils/theme.js';

const icons = {
  light: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </>
  ),
  dark: <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />,
  system: (
    <>
      <rect x="2.5" y="4" width="19" height="13" rx="2" />
      <path d="M12 17v3m-4 0h8" />
    </>
  ),
};

export default function ThemeSwitcher({ theme }) {
  const { t } = useTranslation();
  const mode = useSyncExternalStore(theme.subscribe, theme.current, theme.current);

  return (
    <fieldset className="waline-themes" aria-label={t('theme.title')}>
      {themeModes.map((value) => (
        <button
          type="button"
          key={value}
          data-theme-mode={value}
          aria-pressed={value === mode}
          aria-label={t(`theme.${value}`)}
          title={t(`theme.${value}`)}
          onClick={() => theme.select(value)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {icons[value]}
          </svg>
        </button>
      ))}
    </fieldset>
  );
}
