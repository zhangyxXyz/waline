import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Header from '../../components/Header.jsx';
import download from '../../utils/download.js';
import readFileAsync from '../../utils/readFileAsync.js';
import request from '../../utils/request.js';
import { transformImport } from '../../utils/transformImport.js';
import { requiresOfflineRestore, restoreCommentRelationships } from './relationships.js';

const IMPORT_SOURCES = [
  ['disqus', 'Disqus'],
  ['twikoo', 'Twikoo'],
  ['valine', 'Valine'],
  ['typecho', 'Typecho'],
  ['artalk', 'Artalk'],
  ['commento', 'Commento'],
  ['wordpress', 'WordPress'],
];

const downloadBackup = async () => {
  const data = await request('db');
  const backupFilename = `waline-backup-${new Date().toISOString().replaceAll(/[:.]/gu, '-')}.json`;

  download(JSON.stringify(data, null, '\t'), backupFilename, 'application/json');

  return backupFilename;
};

export default function Migration() {
  const [importLoading, setImportLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [importSource, setImportSource] = useState();
  const [importDropOpen, setImportDropOpen] = useState(false);

  const { t } = useTranslation();
  const uploadRef = useRef(null);
  const groupRef = useRef(null);
  const toggleRef = useRef(null);
  const busy = Boolean(importLoading || exportLoading);

  useEffect(() => {
    if (!importDropOpen) return;
    const dismiss = (event) => {
      if (!groupRef.current?.contains(event.target)) setImportDropOpen(false);
    };
    const escape = (event) => {
      if (event.key === 'Escape') {
        setImportDropOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [importDropOpen]);

  const importDB = (source) => {
    setImportDropOpen(false);
    if (!confirm(t('import clear data confirm'))) {
      return;
    }

    setImportSource(source);
    uploadRef.current.click();
  };

  // oxlint-disable-next-line max-statements
  const importData = async (event) => {
    let backupFilename = '';

    try {
      const text = await readFileAsync(event.target.files[0]);
      const data = importSource ? transformImport(importSource, text) : JSON.parse(text);

      if (!data || data.type !== 'waline') {
        alert('import data format not support!');

        return;
      }

      if (requiresOfflineRestore(data.data.Comment ?? [])) {
        alert(t('management.offlineRestore'));
        return;
      }

      const maxLength = data.tables.reduce(
        (count, tableName) => count + (data.data[tableName]?.length ?? 0),
        0,
      );
      let importedLength = 0;

      setImportLoading(['import backup']);
      backupFilename = await downloadBackup();

      setImportLoading([
        'importing {{importedLength}}/{{maxLength}}',
        { importedLength, maxLength },
      ]);

      const idMaps = {};

      for (const tableName of data.tables) {
        const tableData = data.data[tableName];

        // clean table data if not user table
        if (tableName !== 'Users') {
          // oxlint-disable-next-line no-await-in-loop
          await request({
            url: `db?table=${tableName}`,
            method: 'DELETE',
          });
        }

        idMaps[tableName] ??= {};
        if (!Array.isArray(tableData)) {
          continue;
        }

        for (const data of tableData) {
          let existUserObjectId = false;

          if (tableName === 'Users') {
            // oxlint-disable-next-line no-await-in-loop
            const user = await request(`user?email=${encodeURIComponent(data.email)}`);

            if (user.objectId) {
              existUserObjectId = user.objectId;
            }
          }

          const shouldEditorUser = tableName === 'Users' && existUserObjectId;
          const method = shouldEditorUser ? 'PUT' : 'POST';
          const body =
            tableName === 'Comment'
              ? {
                  ...data,
                  // add default approved status to avoid unsetted status comments import issue
                  status: data.status ?? 'approved',
                  // reset relationship fields
                  rid: undefined,
                  pid: undefined,
                  user_id: undefined,
                }
              : data;

          for (const key in body) {
            if (body[key] === null || body[key] === undefined) {
              // oxlint-disable-next-line typescript/no-dynamic-delete
              delete body[key];
            }
          }

          // oxlint-disable-next-line no-await-in-loop
          const resp = await request({
            url: `db?table=${tableName}${method === 'PUT' ? `&objectId=${existUserObjectId}` : ''}`,
            method,
            body,
          });

          idMaps[tableName][data.objectId] = resp.objectId ?? existUserObjectId;
          importedLength += 1;
          setImportLoading([
            'importing {{importedLength}}/{{maxLength}}',
            { importedLength, maxLength },
          ]);
        }
      }

      setImportLoading(['comment data index relationship reconstruction']);
      await restoreCommentRelationships(
        data.data.Comment ?? [],
        idMaps,
        (updatedLength, maxLength) => {
          setImportLoading([
            'index updating {{importedLength}}/{{maxLength}}',
            { importedLength: updatedLength, maxLength },
          ]);
        },
      );

      alert(t('import success'));
      location.reload();
    } catch (err) {
      // oxlint-disable-next-line no-console
      console.log(err);
      alert(
        backupFilename
          ? `${t('import backup hint', { backupFilename })}\n${err.message}`
          : err.message,
      );
      throw err;
    } finally {
      setImportLoading(false);
      event.target.value = '';
    }
  };

  const exportDB = async () => {
    setExportLoading(true);
    try {
      const data = await request('db');

      download(JSON.stringify(data, null, '\t'), 'waline.json', 'application/javascript');
    } finally {
      setExportLoading(false);
    }
  };

  return (
    <>
      <Header />
      <div className="main">
        <div className="body container waline-migration">
          <div className="typecho-page-title">
            <h2>{t('migration')}</h2>
          </div>
          <div className="typecho-page-main">
            <div className="waline-transfer">
              <div className="waline-transfer-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
                </svg>
              </div>
              <div>
                <h3>{t('migration.exportTitle')}</h3>
                <p>{t('migration.exportHint')}</p>
              </div>
              <button className="btn primary" type="button" onClick={exportDB} disabled={busy}>
                {exportLoading ? t('exporting') : t('export')}
              </button>
            </div>
            <div className="waline-transfer">
              <div className="waline-transfer-icon">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 15V3m-5 5 5-5 5 5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
                </svg>
              </div>
              <div>
                <h3>{t('migration.importTitle')}</h3>
                <p>{t('migration.importHint')}</p>
              </div>
              <div className="btn-group btn-drop" ref={groupRef}>
                <button className="btn" type="button" onClick={() => importDB()} disabled={busy}>
                  {t('import')}
                </button>
                <button
                  ref={toggleRef}
                  aria-expanded={importDropOpen}
                  aria-controls="waline-import-sources"
                  aria-label={t('migration.sources')}
                  title={t('migration.sources')}
                  className="btn dropdown-toggle"
                  type="button"
                  onClick={() => setImportDropOpen(!importDropOpen)}
                  disabled={busy}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </button>
                <ul className="dropdown-menu" id="waline-import-sources" hidden={!importDropOpen}>
                  {IMPORT_SOURCES.map(([source, name]) => (
                    <li key={source}>
                      <button type="button" onClick={() => importDB(source)}>
                        {t('import from', { source: name })}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              {Array.isArray(importLoading) && <output>{t(...importLoading)}</output>}
              <input
                ref={uploadRef}
                onChange={importData}
                type="file"
                style={{ display: 'none' }}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
