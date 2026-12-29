import { useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconCheck, IconPackage } from './Icons';
import { playClick, playComplete } from '../sound';
import { getFolderAncestors } from '../utils';

/**
 * Modal shown when importing a .testpack / JSON backup or shared folder/test package.
 * Offers Merge with existing (default, safe ID deduplication) vs Replace all (for full backups).
 */
export function TestPackImportModal({ fileName, parsed, defaultFolderId = null, onImport, onClose }) {
  const { db, c, t, toast } = useApp();
  const { pack, summary } = parsed;
  const isFull = summary.kind === 'full';
  const [mode, setMode] = useState('merge'); // 'merge' | 'replace'
  const [targetFolderId, setTargetFolderId] = useState(defaultFolderId || '');

  const kindLabel =
    summary.kind === 'full'
      ? t('packKindFull')
      : summary.kind === 'folder'
        ? t('packKindFolder')
        : t('packKindTest');

  const confirm = () => {
    onImport(pack, {
      mode: isFull ? mode : 'merge',
      targetFolderId: mode === 'merge' && !isFull ? targetFolderId || null : null,
    });
    playComplete();
    toast(t('packImportedToast', { tests: summary.testCount, folders: summary.folderCount }));
    onClose();
  };

  return (
    <Modal
      title={`${t('importBackupTitle')}${fileName ? ` · ${fileName}` : ''}`}
      width="max-w-lg"
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn kind={isFull && mode === 'replace' ? 'danger' : 'primary'} onClick={confirm}>
            <IconPackage size={15} /> {t('importPackConfirm')}
          </Btn>
        </>
      }
    >
      <div className="space-y-4">
        <div className={`rounded-2xl border p-4 ${c.bg} ${c.border}`}>
          <div className="mb-2 flex items-center gap-2">
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${c.badgePdf}`}>
              {kindLabel}
            </span>
            {summary.appVersion && <span className={`text-xs ${c.sub}`}>v{summary.appVersion}</span>}
          </div>
          <div className={`grid gap-2 pt-1 text-center ${summary.courseCount > 0 ? 'grid-cols-4' : 'grid-cols-3'}`}>
            <div className={`rounded-xl border p-2.5 ${c.card} ${c.border}`}>
              <div className={`text-lg font-bold tabular-nums ${c.text}`}>{summary.folderCount}</div>
              <div className={`text-[11px] ${c.sub}`}>{t('folders')}</div>
            </div>
            <div className={`rounded-xl border p-2.5 ${c.card} ${c.border}`}>
              <div className={`text-lg font-bold tabular-nums ${c.text}`}>{summary.testCount}</div>
              <div className={`text-[11px] ${c.sub}`}>{t('testsLabel')}</div>
            </div>
            <div className={`rounded-xl border p-2.5 ${c.card} ${c.border}`}>
              <div className={`text-lg font-bold tabular-nums ${c.primaryText}`}>{summary.questionCount}</div>
              <div className={`text-[11px] ${c.sub}`}>{t('question')}</div>
            </div>
            {summary.courseCount > 0 && (
              <div className={`rounded-xl border p-2.5 ${c.card} ${c.border}`}>
                <div className={`text-lg font-bold tabular-nums ${c.correctText}`}>{summary.courseCount}</div>
                <div className={`text-[11px] ${c.sub}`}>{t('coursesNav')}</div>
              </div>
            )}
          </div>
        </div>

        {isFull ? (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                playClick();
                setMode('merge');
              }}
              className={`flex w-full items-start gap-3 rounded-2xl border-2 p-3.5 text-left ${
                mode === 'merge' ? c.selectedBox : `${c.border} ${c.bg}`
              }`}
            >
              <span className="flex-1">
                <span className={`block text-sm font-semibold ${c.text}`}>{t('packMergeTitle')}</span>
                <span className={`mt-0.5 block text-xs ${c.sub}`}>{t('packMergeDesc')}</span>
              </span>
              {mode === 'merge' && <IconCheck size={16} className={c.primaryText} />}
            </button>

            <button
              type="button"
              onClick={() => {
                playClick();
                setMode('replace');
              }}
              className={`flex w-full items-start gap-3 rounded-2xl border-2 p-3.5 text-left ${
                mode === 'replace' ? c.wrongBox : `${c.border} ${c.bg}`
              }`}
            >
              <span className="flex-1">
                <span className={`block text-sm font-semibold ${mode === 'replace' ? c.wrongText : c.text}`}>
                  {t('packReplaceTitle')}
                </span>
                <span className={`mt-0.5 block text-xs ${c.sub}`}>{t('packReplaceDesc')}</span>
              </span>
              {mode === 'replace' && <IconCheck size={16} className={c.wrongText} />}
            </button>
          </div>
        ) : (
          <div>
            <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('saveToFolder')}</label>
            <select
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`}
            >
              <option value="">{t('rootLevel')}</option>
              {db.folders
                .map((f) => ({
                  id: f.id,
                  path: getFolderAncestors(db.folders, f.id)
                    .map((a) => a.name)
                    .join(' › '),
                }))
                .sort((a, b) => a.path.localeCompare(b.path))
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.path}
                  </option>
                ))}
            </select>
          </div>
        )}
      </div>
    </Modal>
  );
}
