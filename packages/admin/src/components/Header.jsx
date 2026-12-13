// oxlint-disable no-underscore-dangle
import React, { useContext, useMemo } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useDispatch, useSelector } from 'react-redux';
import { Link, NavLink, useNavigate } from 'react-router';

import { LANGUAGE_OPTIONS } from '../locales/index.js';
import { buildAvatar } from '../pages/manage-comments/utils.js';
import { ThemeContext } from '../utils/theme.js';
import ThemeSwitcher from './ThemeSwitcher.jsx';

const repository = 'https://github.com/zhangyxXyz/waline';

export default function Header() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const user = useSelector((state) => state.user);
  const { t, i18n } = useTranslation();
  const theme = useContext(ThemeContext);
  const version = user?.__version?.replace(/^v/u, '');
  const release = /^\d+\.\d+\.\d+-seiun$/u.test(version) ? `v${version}` : null;

  const defaultLanguage = useMemo(() => {
    const option = LANGUAGE_OPTIONS.find((option) => option.alias.includes(i18n.language));

    return option?.value ?? '';
  }, [i18n.language]);

  const updateLanguage = (event) => {
    i18n.changeLanguage(event.target.value);
  };

  const onLogout = (event) => {
    event.preventDefault();
    dispatch.user.logout();
    navigate('/ui/login');
  };

  const siteName = window.SITE_NAME || 'Waline';
  const homePath = user?.objectId
    ? user.type === 'administrator'
      ? '/ui'
      : '/ui/profile'
    : '/ui/login';

  const navItems = [
    { to: '/ui', label: t('comment') },
    { to: '/ui/visits', label: t('visits.title') },
    { to: '/ui/mail', label: t('mail.title') },
    { to: '/ui/user', label: t('user') },
    { to: '/ui/migration', label: t('migration') },
  ];

  return [
    <header className="typecho-head-nav clear-fix" key="header">
      <div className="waline-header">
        <div className="waline-brand">
          <Link to={homePath} className="waline-brand-link">
            <svg className="waline-brand-mark" aria-hidden="true" viewBox="0 0 40 40">
              <path
                fill="currentColor"
                d="M20 2a17.5 17.5 0 0 0-14.9 26.7L2 38l10.5-2.7A17.5 17.5 0 1 0 20 2Z"
              />
              <path
                fill="white"
                d="M17 8c1.3 7.5 2.5 9 10 10.3C19.5 19.6 18.3 21 17 29c-1.4-8-2.6-9.4-10-10.7C14.4 17 15.6 15.5 17 8Zm11-1c.7 3.4 1.3 4 4.5 4.6C29.3 12.3 28.7 13 28 16c-.7-3-1.3-3.7-4.5-4.4C26.7 11 27.3 10.4 28 7Z"
              />
            </svg>
            <strong>{siteName}</strong>
          </Link>
          <div className="waline-repository">
            <a href={repository} target="_blank" rel="noreferrer">
              Waline
            </a>
            {release && (
              <a href={`${repository}/releases/tag/${release}`} target="_blank" rel="noreferrer">
                {release}
              </a>
            )}
          </div>
        </div>

        {user?.type === 'administrator' ? (
          <nav id="typecho-nav-list" className="waline-nav">
            <ul className="root">
              {navItems.map((item) => (
                <li className="parent" key={item.to}>
                  <NavLink to={item.to} end>
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <div className="operate">
          {theme && <ThemeSwitcher theme={theme} />}
          <div className="language-select">
            <svg
              className="waline-language-icon"
              viewBox="0 0 24 24"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <circle cx="12" cy="12" r="9" />
              <ellipse cx="12" cy="12" rx="4" ry="9" />
              <path d="M3 12h18" />
            </svg>
            <select
              aria-label={t('management.language')}
              value={defaultLanguage}
              onChange={updateLanguage}
            >
              {LANGUAGE_OPTIONS.map((options) => (
                <option key={options.value} value={options.value}>
                  {options.label}
                </option>
              ))}
            </select>
          </div>
          {user?.type ? (
            <Link to="/ui/profile" className="author">
              <img
                className="author-avatar"
                src={buildAvatar(user.email, user.avatar)}
                alt={user.display_name || 'Waline'}
              />
              <span className="author-name">{user.display_name}</span>
            </Link>
          ) : null}

          {user?.type ? (
            <button
              type="button"
              className="exit"
              onClick={onLogout}
              aria-label={t('logout')}
              title={t('logout')}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5m6-13 5 5-5 5m-7-5h12" />
              </svg>
              <span>{t('logout')}</span>
            </button>
          ) : null}
        </div>
      </div>
    </header>,
    user?.type && (window.WALINE_STORAGE ?? user.storage) === 'leancloud' ? (
      <div className="upgrade-tips clear-fix" key="leancloud-warning">
        <Trans
          i18nKey="leancloud warning"
          defaults="<a href='https://github.com/orgs/walinejs/discussions/3370' target='_blank'>Leancloud will cease external services soon</a>. If you are using it, please migration your comment data as soon as possible."
          components={{
            // oxlint-disable-next-line id-length, jsx-a11y/anchor-is-valid, jsx-a11y/anchor-has-content
            a: <a />,
          }}
          transKeepBasicHtmlNodesFor={['a']}
        />
      </div>
    ) : null,
  ];
}
