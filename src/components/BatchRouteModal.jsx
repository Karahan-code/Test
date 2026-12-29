import { useMemo, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconCheck, IconFileText, IconFolder, IconSparkles } from './Icons';
import { getFolderAncestors, routeBatchPdfFiles } from '../utils';
import { playClick } from '../sound';

/**
 * Smart Batch PDF Auto-Router Preview Modal (shown when 2+ PDFs are dropped/picked at once).
 * Pre-matches each PDF filename against existing course folders & exam subfolders (Vize/Final/Yaz Okulu)
 * and lets the user tweak any destination before queuing all files into ImportQueueContext.
 */
export function BatchRouteModal({ files, defaultFolderId = null, onConfirm, onClose }) {
  const { db, c, t, themeName } = useApp();
  const isDark = themeName === 'dark';

  const folderOptions = useMemo(() => {
    return (db.folders || [])
      .map((f) => ({
        id: f.id,
        path: getFolderAncestors(db.folders, f.id)
          .map((a) => a.name)
          .join(' › '),
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [db.folders]);

  const [entries, setEntries] = useState(() => {
    const routed = routeBatchPdfFiles(
      (files || []).map((f) => f.name),
      db.folders || [],
      defaultFolderId
    );
    return (files || []).map((file, i) => ({
      file,
      targetFolderId: routed[i]?.targetFolderId || defaultFolderId || '',
      confidence: routed[i]?.confidence || 'none',
      matchedLabel: routed[i]?.matchedLabel || '',
    }));
  });

  const setFolderFor = (idx, folderId) => {
    playClick();
    setEntries((prev) =>
      prev.map((item, i) =>
        i === idx ? { ...item, targetFolderId: folderId, confidence: 'manual' } : item
      )
    );
  };

  const applyAllToFolder = (folderId) => {
    playClick();
    setEntries((prev) => prev.map((item) => ({ ...item, targetFolderId: folderId, confidence: 'manual' })));
  };

  const autoMatchedCount = entries.filter((e) => e.confidence === 'high' || e.confidence === 'medium').length;

  return (
    <Modal
      onClose={onClose}
      title={t('batchRouteTitle', { n: entries.length })}
      width="max-w-2xl"
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn
            kind="primary"
            onClick={() =>
              onConfirm(
                entries.map((e) => ({
                  file: e.file,
                  targetFolderId: e.targetFolderId || null,
                }))
              )
            }
          >
            <IconCheck size={15} /> {t('batchRouteConfirm', { n: entries.length })}
          </Btn>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`text-xs ${c.sub}`}>
            {t('batchRouteDesc', { matched: autoMatchedCount, total: entries.length })}
          </p>
          <div className="flex items-center gap-2">
            <span className={`text-[11px] ${c.sub}`}>{t('batchRouteSetAll')}:</span>
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value !== '__none__') applyAllToFolder(e.target.value);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs outline-none ${c.input}`}
            >
              <option value="__none__">{t('chooseFolder')}</option>
              <option value="">{t('unfiled')}</option>
              {folderOptions.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={`max-h-80 space-y-2 overflow-y-auto rounded-xl border p-2.5 ${c.border} ${isDark ? 'bg-[#131314]' : 'bg-[#F8F9FA]'}`}>
          {entries.map((item, idx) => (
            <div
              key={`${item.file.name}-${idx}`}
              className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 ${c.card} ${c.border}`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <IconFileText size={16} className={`flex-none ${c.primaryText}`} />
                <div className="min-w-0 flex-1">
                  <div className={`truncate text-xs font-semibold ${c.text}`} title={item.file.name}>
                    {item.file.name}
                  </div>
                  {(item.confidence === 'high' || item.confidence === 'medium') && item.matchedLabel && (
                    <div className={`mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold ${c.correctText}`}>
                      <IconSparkles size={10} /> {t('batchRouteAutoMatched')}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <IconFolder size={13} className={c.sub} />
                <select
                  value={item.targetFolderId || ''}
                  onChange={(e) => setFolderFor(idx, e.target.value)}
                  className={`max-w-[230px] rounded-lg border px-2.5 py-1 text-xs outline-none ${c.input}`}
                >
                  <option value="">{t('unfiled')}</option>
                  {folderOptions.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.path}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
