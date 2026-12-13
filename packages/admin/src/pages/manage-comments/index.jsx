import cls from 'classnames';
import React, { useEffect, useReducer, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { useSelector } from 'react-redux';

import Header from '../../components/Header.jsx';
import LevelSettings from '../../components/LevelSettings.jsx';
import Paginator from '../../components/Paginator.jsx';
import RegionDatabase from '../../components/RegionDatabase.jsx';
import RegionSettings from '../../components/RegionSettings.jsx';
import ServiceSettings from '../../components/ServiceSettings.jsx';
import {
  auditCommentRegions,
  deleteComment,
  getCommentList,
  replyComment,
  updateComment,
} from '../../services/comment.js';
import { useDropdown } from '../../utils/useDropdown.js';
import { buildAvatar, formatDate, getCommentEditDraft, getPostUrl } from './utils.js';

export default function ManageComments() {
  const { t } = useTranslation();
  const keywordRef = useRef(null);
  const replyTextAreaRef = useRef(null);
  const editCommentRef = useRef({});
  const user = useSelector((state) => state.user);
  const [list, setList] = useState({
    page: 1,
    totalPages: 0,
    spamCount: 0,
    waitingCount: 0,
    data: [],
  });
  const [filter, dispatch] = useReducer((state, action) => ({ ...state, ...action }), {
    owner: 'all',
    status: 'approved',
    keyword: '',
  });
  const [cmtHandler, setCmtHandler] = useState({});
  const { open: actDropStatus, setOpen: setActDropStatus, groupRef, toggleRef } = useDropdown();
  const [commentIds, setCommentIds] = useState([]);
  const [listStatus, setListStatus] = useState('loading');
  const [regionBusy, setRegionBusy] = useState(false);
  const [regionReport, setRegionReport] = useState(null);
  const [activePanel, setActivePanel] = useState('comments');

  useEffect(() => {
    if (!regionReport || regionBusy) return;
    const timer = setTimeout(() => setRegionReport(null), 8000);
    return () => clearTimeout(timer);
  }, [regionReport, regionBusy]);

  const refreshComments = () => {
    // Changing the filter object identity re-runs the list effect for the current page.
    dispatch({});
  };

  const auditRegions = async () => {
    setRegionBusy(true);
    setRegionReport('');
    try {
      let page = 1;
      const totals = { scanned: 0, resolved: 0, missingIP: 0, unmatched: 0 };
      while (page) {
        // Each batch returns the cursor for the next request.
        // oxlint-disable-next-line no-await-in-loop
        const result = await auditCommentRegions(page);
        for (const key of Object.keys(totals)) totals[key] += result[key];
        page = result.nextPage;
      }
      refreshComments();
      setRegionReport({ key: 'region.auditResult', values: totals });
    } catch {
      setRegionReport({ key: 'region.auditFailed' });
    } finally {
      setRegionBusy(false);
    }
  };

  useEffect(() => {
    if (cmtHandler.action === 'edit' && cmtHandler.draft) {
      editCommentRef.current = cmtHandler.draft;
    }
  }, [cmtHandler]);

  const FILTERS = [
    [
      'owner',
      [
        { type: 'all', name: <Trans i18nKey="all" /> },
        { type: 'mine', name: <Trans i18nKey="mine" /> },
      ],
    ],
    [
      'status',
      [
        { type: 'approved', name: <Trans i18nKey="approved" /> },
        { type: 'waiting', name: <Trans i18nKey="waiting" /> },
        { type: 'spam', name: <Trans i18nKey="spam" /> },
      ],
    ],
  ];

  const updateFilter = (key, type) => {
    setList((current) => (current.page === 1 ? current : { ...current, page: 1 }));
    dispatch({ [key]: type });
  };

  useEffect(() => {
    const controller = new AbortController();

    const loadComments = async () => {
      setListStatus('loading');
      setCommentIds([]);
      setActDropStatus(false);
      try {
        const data = await getCommentList({
          page: list.page,
          filter,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;
        setList((current) => ({ ...current, ...data }));
        setListStatus('ready');
      } catch (err) {
        if (err.name !== 'AbortError') {
          setListStatus('error');
          // oxlint-disable-next-line no-console
          console.error(err);
        }
      }
    };

    void loadComments();

    return () => controller.abort();
  }, [filter, list.page, setActDropStatus]);

  const createActions = (comment) =>
    [
      {
        key: 'approved',
        name: t('approved button'),
        show: true,
        disable: comment && comment.status === 'approved',
        async action() {
          if (comment) {
            await updateComment(comment.objectId, { status: 'approved' });
            setList((current) => {
              const data = current.data.filter(({ objectId }) => objectId !== comment.objectId);
              let { waitingCount, spamCount } = current;

              if (comment.status === 'waiting') waitingCount = Math.max(waitingCount - 1, 0);
              if (comment.status === 'spam') spamCount = Math.max(spamCount - 1, 0);

              return { ...current, data, waitingCount, spamCount };
            });
          } else {
            await Promise.all(
              commentIds.map((objectId) => updateComment(objectId, { status: 'approved' })),
            );
            refreshComments();
          }
        },
      },
      {
        key: 'waiting',
        name: t('waiting'),
        show: true,
        disable: comment && comment.status === 'waiting',
        async action() {
          if (comment) {
            await updateComment(comment.objectId, { status: 'waiting' });
            setList((current) => {
              const data = current.data.filter(({ objectId }) => objectId !== comment.objectId);
              const spamCount =
                comment.status === 'spam' ? Math.max(current.spamCount - 1, 0) : current.spamCount;

              return { ...current, data, spamCount, waitingCount: current.waitingCount + 1 };
            });
          } else {
            await Promise.all(
              commentIds.map((objectId) => updateComment(objectId, { status: 'waiting' })),
            );
            refreshComments();
          }
        },
      },
      {
        key: 'spam',
        show: true,
        name: comment ? t('spam') : t('mark as spam'),
        disable: comment && comment.status === 'spam',
        async action() {
          if (comment) {
            await updateComment(comment.objectId, { status: 'spam' });
            setList((current) => ({
              ...current,
              data: current.data.filter(({ objectId }) => objectId !== comment.objectId),
              spamCount: current.spamCount + 1,
            }));
          } else {
            await Promise.all(
              commentIds.map((objectId) => updateComment(objectId, { status: 'spam' })),
            );
            refreshComments();
          }
        },
      },
      {
        key: 'sticky',
        show: comment && !comment.rid && comment.status === 'approved',
        name: comment && comment.sticky ? t('disable sticky') : t('sticky'),
        async action(event) {
          event.preventDefault();

          const sticky = !comment.sticky;

          await updateComment(comment.objectId, { sticky: sticky ? 1 : 0 });
          setList((current) => ({
            ...current,
            data: current.data.map((cmt) =>
              cmt.objectId === comment.objectId ? { ...cmt, sticky } : cmt,
            ),
          }));
        },
      },
      {
        key: 'edit',
        show: comment,
        name: t('edit'),
        action() {
          setCmtHandler({
            id: comment.objectId,
            action: 'edit',
            draft: getCommentEditDraft(comment),
          });
        },
      },
      {
        key: 'reply',
        show: comment && comment.status === 'approved' && comment.canReply !== false,
        name: t('reply'),
        action() {
          const handler = {};

          if (cmtHandler.id !== comment.objectId && cmtHandler.action !== 'reply') {
            handler.id = comment.objectId;
            handler.action = 'reply';
          }
          setCmtHandler(handler);
        },
      },
      {
        key: 'delete',
        name: t('delete'),
        show: true,
        async action() {
          const text = comment
            ? t('delete one confirm', { nick: comment.nick })
            : t('delete multiple confirm');

          if (!confirm(text)) {
            return;
          }

          if (comment) {
            await deleteComment(comment.objectId);
            setList((current) => ({
              ...current,
              data: current.data.filter(({ objectId }) => objectId !== comment.objectId),
            }));
          } else {
            await Promise.all(commentIds.map((id) => deleteComment(id)));
            refreshComments();
          }
        },
      },
    ].filter(({ show }) => show);

  const cmtReply = async ({ pid, rid, url, at }) => {
    const comment = replyTextAreaRef.current.value;

    if (!comment) {
      return null;
    }

    const { display_name, email, url: link } = user;

    try {
      await replyComment({
        nick: display_name,
        mail: email,
        ua: navigator.userAgent,
        link,
        url,
        comment,
        pid,
        rid: rid ?? pid,
        at,
      });
    } catch {
      alert(t('reply failed'));
      return;
    }

    location.reload();
  };

  const onEditComment = async (idx) => {
    const comment = list.data[idx];
    const draft = { ...editCommentRef.current };
    const updated = await updateComment(comment.objectId, draft);

    setList(({ data, ...rest }) => ({
      ...rest,
      data: data.map((item) =>
        item.objectId === comment.objectId ? { ...item, ...updated } : item,
      ),
    }));
    editCommentRef.current = {};
    setCmtHandler({});
  };

  const comments = listStatus === 'ready' ? list.data : [];
  const allSelected =
    comments.length > 0 && comments.every(({ objectId }) => commentIds.includes(objectId));

  return (
    <>
      <Header />
      {regionReport && (
        <div className="waline-audit-toast">
          <output aria-live="polite">{t(regionReport.key, regionReport.values)}</output>
          <button
            type="button"
            aria-label={t('management.close')}
            onClick={() => setRegionReport(null)}
          >
            ×
          </button>
        </div>
      )}
      <div className="main">
        <div className="body container">
          {user?.type === 'administrator' && (
            <nav className="waline-management-tabs" aria-label={t('management.tabs')}>
              <button
                type="button"
                aria-pressed={activePanel === 'comments'}
                onClick={() => setActivePanel('comments')}
              >
                {t('manage comments')}
              </button>
              <button
                type="button"
                aria-pressed={activePanel === 'service'}
                onClick={() => setActivePanel('service')}
              >
                {t('settings.comments')}
              </button>
              <button
                type="button"
                aria-pressed={activePanel === 'images'}
                onClick={() => setActivePanel('images')}
              >
                {t('settings.images')}
              </button>
              <button
                type="button"
                aria-pressed={activePanel === 'ip'}
                onClick={() => setActivePanel('ip')}
              >
                {t('region.title')}
              </button>
              <button
                type="button"
                aria-pressed={activePanel === 'levels'}
                onClick={() => setActivePanel('levels')}
              >
                {t('levels.title')}
              </button>
            </nav>
          )}
          <div className="typecho-page-title waline-comments-title">
            <h2>
              {t(
                activePanel === 'images'
                  ? 'settings.images'
                  : activePanel === 'service'
                    ? 'settings.comments'
                    : activePanel === 'ip'
                      ? 'region.title'
                      : activePanel === 'levels'
                        ? 'levels.title'
                        : 'manage comments',
              )}
            </h2>
          </div>
          <main className="row typecho-page-main">
            {user?.type === 'administrator' && activePanel === 'images' && (
              <div className="waline-ip-panel">
                <ServiceSettings section="images" />
              </div>
            )}
            {user?.type === 'administrator' && activePanel === 'service' && (
              <div className="waline-ip-panel">
                <ServiceSettings section="comments" />
              </div>
            )}
            {user?.type === 'administrator' && activePanel === 'levels' && (
              <div className="waline-ip-panel">
                <LevelSettings />
              </div>
            )}
            {user?.type === 'administrator' && activePanel === 'ip' && (
              <div className="waline-ip-panel">
                <RegionSettings />
                <RegionDatabase />
                <section className="waline-region-audit-card">
                  <h3>{t('region.auditTitle')}</h3>
                  <p>{t('region.auditTip')}</p>
                  <button
                    type="button"
                    className="btn waline-region-audit"
                    disabled={regionBusy}
                    onClick={auditRegions}
                    title={t('region.auditTip')}
                  >
                    {t(regionBusy ? 'region.auditing' : 'region.audit')}
                  </button>
                </section>
              </div>
            )}
            <div
              className="col-mb-12 typecho-list"
              style={{ display: activePanel === 'comments' ? undefined : 'none' }}
            >
              <div className="waline-filters">
                {FILTERS.map(([key, FILTER]) => (
                  <ul
                    key={key}
                    className={cls('typecho-option-tabs', {
                      right: key === 'owner',
                    })}
                  >
                    {FILTER.map(({ type, name }) => (
                      <li className={cls({ current: type === filter[key] })} key={type}>
                        <button
                          type="button"
                          aria-pressed={type === filter[key]}
                          onClick={() => updateFilter(key, type)}
                        >
                          {name}
                          {key === 'status' && type !== 'approved' && list[`${type}Count`] > 0 ? (
                            <span className="balloon">{list[`${type}Count`]}</span>
                          ) : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>

              <div className="typecho-list-operate clear-fix">
                <form method="get">
                  <div className="operate">
                    <label>
                      <i className="sr-only">{t('select all')}</i>
                      <input
                        type="checkbox"
                        className="typecho-table-select-all"
                        checked={allSelected}
                        disabled={!comments.length}
                        onChange={() =>
                          setCommentIds(allSelected ? [] : comments.map(({ objectId }) => objectId))
                        }
                      />
                    </label>
                    <div className="btn-group btn-drop" ref={groupRef}>
                      <button
                        ref={toggleRef}
                        className="btn dropdown-toggle btn-s"
                        aria-expanded={actDropStatus}
                        aria-controls="waline-batch-actions"
                        disabled={!commentIds.length}
                        type="button"
                        onClick={() => setActDropStatus(!actDropStatus)}
                      >
                        <i className="sr-only">{t('action')}</i>
                        {t('selected items')}
                        <svg viewBox="0 0 16 16" aria-hidden="true">
                          <path d="m4 6 4 4 4-4" />
                        </svg>
                      </button>
                      <ul
                        id="waline-batch-actions"
                        className="dropdown-menu"
                        hidden={!actDropStatus}
                      >
                        {createActions().map(({ key, name, action }) => (
                          <li key={key}>
                            <button
                              type="button"
                              onClick={(event) => {
                                setActDropStatus(false);
                                return action(event);
                              }}
                            >
                              {name}
                            </button>
                          </li>
                        ))}
                      </ul>{' '}
                      {/* {filter.status === 'spam' ? (
                      <button lang="你确认要删除所有垃圾评论吗?" className="btn btn-s btn-warn btn-operate">删除所有垃圾评论</button>
                    ) : null} */}
                    </div>
                  </div>
                  <search className="search">
                    <input
                      type="text"
                      ref={keywordRef}
                      className="text-s"
                      aria-label={t('please input keywords')}
                      placeholder={t('please input keywords')}
                    />{' '}
                    <button
                      type="submit"
                      className="btn btn-s"
                      onClick={(event) => {
                        event.preventDefault();
                        updateFilter('keyword', keywordRef.current.value);
                      }}
                    >
                      {t('filter')}
                    </button>
                  </search>
                </form>
              </div>

              <form method="post" name="manage_comments" className="operate-form">
                <div className="typecho-table-wrap">
                  <table
                    className="typecho-list-table waline-comments"
                    aria-busy={listStatus === 'loading'}
                  >
                    <colgroup>
                      <col width="3%" />
                      <col width="6%" />
                      <col width="20%" />
                      <col width="71%" />
                    </colgroup>
                    <thead>
                      <tr>
                        <th aria-label={t('select')}> </th>
                        <th aria-label={t('avatar')}> </th>
                        <th>{t('author')}</th>
                        <th>{t('content')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!comments.length && (
                        <tr>
                          <td colSpan="4" className="waline-list-status">
                            <output>
                              {t(
                                `management.comments.${listStatus === 'ready' ? 'empty' : listStatus}`,
                              )}
                            </output>
                          </td>
                        </tr>
                      )}
                      {comments.map(
                        (
                          {
                            objectId,
                            nick,
                            mail,
                            avatar,
                            link,
                            comment,
                            orig,
                            ip,
                            addr,
                            url,
                            status,
                            rid,
                            pid,
                            sticky,
                            time,
                            insertedAt,
                            visibility,
                            canReply,
                          },
                          idx,
                        ) =>
                          cmtHandler.id === objectId && cmtHandler.action === 'edit' ? (
                            <tr className="comment-edit" key={objectId}>
                              <td aria-hidden="true"> </td>
                              {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label */}
                              <td colSpan="2" style={{ verticalAlign: 'top' }}>
                                <div className="comment-edit-info">
                                  <p>
                                    <label htmlFor={`comment-${objectId}-author`}>
                                      {t('username')}
                                    </label>
                                    <input
                                      className="text-s w-100"
                                      id={`comment-${objectId}-author`}
                                      name="author"
                                      type="text"
                                      defaultValue={nick}
                                      onChange={(event) =>
                                        (editCommentRef.current.nick = event.target.value)
                                      }
                                    />
                                  </p>
                                  <p>
                                    <label htmlFor={`comment-${objectId}-mail`}>{t('email')}</label>
                                    <input
                                      className="text-s w-100"
                                      type="email"
                                      name="mail"
                                      id={`comment-${objectId}-mail`}
                                      defaultValue={mail}
                                      onChange={(event) =>
                                        (editCommentRef.current.mail = event.target.value)
                                      }
                                    />
                                  </p>
                                  <p>
                                    <label htmlFor={`comment-${objectId}-url`}>
                                      {t('homepage')}
                                    </label>
                                    <input
                                      className="text-s w-100"
                                      type="text"
                                      name="url"
                                      id={`comment-${objectId}-url`}
                                      defaultValue={link}
                                      onChange={(event) =>
                                        (editCommentRef.current.link = event.target.value)
                                      }
                                    />
                                  </p>
                                </div>
                              </td>
                              {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label */}
                              <td style={{ verticalAlign: 'top' }}>
                                <div className="comment-edit-content">
                                  <p>
                                    <label htmlFor={`comment-${objectId}-text`}>
                                      {t('content')}
                                    </label>
                                    <textarea
                                      name="text"
                                      id={`comment-${objectId}-text`}
                                      rows="6"
                                      className="w-90 mono"
                                      defaultValue={orig ?? comment}
                                      onChange={(event) =>
                                        (editCommentRef.current.comment = event.target.value)
                                      }
                                    />
                                  </p>
                                  <p>
                                    <button
                                      type="button"
                                      className="btn btn-s primary"
                                      onClick={() => onEditComment(idx)}
                                    >
                                      {t('submit')}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-s cancel"
                                      onClick={() => setCmtHandler({})}
                                    >
                                      {t('cancel')}
                                    </button>
                                  </p>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            <tr id={`comment-${objectId}`} key={objectId}>
                              <td>
                                <input
                                  type="checkbox"
                                  value={objectId}
                                  aria-label={t('select item')}
                                  checked={commentIds.includes(objectId)}
                                  onChange={() =>
                                    setCommentIds(
                                      commentIds.includes(objectId)
                                        ? commentIds.filter((id) => id !== objectId)
                                        : [...commentIds, objectId],
                                    )
                                  }
                                />
                              </td>
                              <td>
                                <div className="comment-avatar">
                                  <img
                                    className="avatar"
                                    src={buildAvatar(mail, avatar)}
                                    alt={nick}
                                    width="40"
                                    height="40"
                                  />
                                </div>
                              </td>
                              <td className="comment-head">
                                <div className="comment-meta">
                                  <strong className="comment-author">
                                    {link ? (
                                      <a
                                        href={
                                          link.startsWith('https://') ? link : `https://${link}`
                                        }
                                        rel="external nofollow noreferrer"
                                        target="_blank"
                                      >
                                        {nick}
                                      </a>
                                    ) : (
                                      nick
                                    )}
                                  </strong>
                                  <br />
                                  <span>
                                    <a href={`mailto:${mail}`} target="_blank" rel="noreferrer">
                                      {mail}
                                    </a>
                                  </span>
                                  {mail && <br />}
                                  <span>{ip}</span>
                                  {ip && <br />}
                                  <span>{addr}</span>
                                </div>
                              </td>
                              <td className="comment-body">
                                {visibility === 'private' && (
                                  <strong>
                                    {t('private reply', {
                                      defaultValue:
                                        'Private reply · participants and administrators only',
                                    })}
                                  </strong>
                                )}
                                <div className="comment-date">
                                  {formatDate(insertedAt ?? time)} {t('at')}{' '}
                                  <a href={getPostUrl(url)} target="_blank" rel="noreferrer">
                                    {url}
                                  </a>
                                </div>
                                <div
                                  className="comment-content"
                                  dangerouslySetInnerHTML={{ __html: comment }}
                                />
                                {cmtHandler.id === objectId && cmtHandler.action === 'reply' ? (
                                  <div className="comment-reply">
                                    <p>
                                      <label htmlFor="text" className="sr-only">
                                        {t('content')}
                                      </label>
                                      <textarea
                                        id="text"
                                        name="text"
                                        className="w-90 mono"
                                        rows="3"
                                        ref={replyTextAreaRef}
                                      />
                                    </p>
                                    <p>
                                      <button
                                        type="button"
                                        className="btn btn-s primary"
                                        onClick={(event) => {
                                          event.preventDefault();
                                          cmtReply({
                                            rid,
                                            pid: objectId,
                                            url,
                                            at: nick,
                                          });
                                        }}
                                      >
                                        {t('reply')}
                                      </button>{' '}
                                      <button
                                        type="button"
                                        className="btn btn-s cancel"
                                        onClick={() => {
                                          editCommentRef.current = {};
                                          setCmtHandler({});
                                        }}
                                      >
                                        {t('cancel')}
                                      </button>
                                    </p>
                                  </div>
                                ) : null}
                                <div className="comment-action">
                                  {createActions({
                                    canReply,
                                    objectId,
                                    nick,
                                    status,
                                    rid,
                                    pid,
                                    sticky,
                                    mail,
                                    link,
                                    comment,
                                    orig,
                                  }).map(({ key, disable, name, action }) =>
                                    disable ? (
                                      <span className="weak" key={key}>
                                        {name}
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        key={key}
                                        className={`operate-${key}`}
                                        onClick={action}
                                      >
                                        {name}
                                      </button>
                                    ),
                                  )}
                                </div>
                              </td>
                            </tr>
                          ),
                      )}
                    </tbody>
                  </table>
                </div>
              </form>

              <div className="typecho-list-operate clear-fix">
                <form method="get">
                  <Paginator
                    current={list.page}
                    total={list.totalPages}
                    onChange={(page) => setList((current) => ({ ...current, page }))}
                  />
                </form>
              </div>
            </div>
          </main>
        </div>
      </div>
    </>
  );
}
