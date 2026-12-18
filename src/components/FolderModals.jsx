import { useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconCheck, IconFolder, IconHome, IconSparkles } from './Icons';
import {
  canMoveFolder,
  DEFAULT_FOLDER_COLOR,
  FOLDER_COLORS,
  getDescendantFolderIds,
} from '../utils';

/** 8-color explicit HEX swatch picker (no CSS variables). */
export function ColorSwatches({ value, onChange }) {
  const { lang, themeName } = useApp();
  const activeRing =
    themeName === 'dark'
      ? 'ring-2 ring-[#FFFFFF] ring-offset-2 ring-offset-[#1E1F22]'
      : 'ring-2 ring-[#202124] ring-offset-2 ring-offset-[#FFFFFF]';
  return (
    <div className="flex flex-wrap gap-2.5">
      {FOLDER_COLORS.map((col) => {
        const active = (value || DEFAULT_FOLDER_COLOR).toLowerCase() === col.hex.toLowerCase();
        return (
          <button
            key={col.hex}
            type="button"
            title={lang === 'tr' ? col.nameTr : col.nameEn}
            onClick={() => onChange(col.hex)}
            style={{ backgroundColor: col.hex }}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-transform hover:scale-110 ${
              active ? activeRing : ''
            }`}
          >
            {active && <IconCheck size={15} className="text-[#FFFFFF]" />}
          </button>
        );
      })}
    </div>
  );
}

/** Modal to create a root folder or subfolder with name + color picker. */
export function FolderCreateModal({ parentFolder, onSubmit, onClose }) {
  const { c, t } = useApp();
  const [name, setName] = useState('');
  const [color, setColor] = useState(parentFolder?.color || DEFAULT_FOLDER_COLOR);

  const submit = () => {
    if (!name.trim()) return;
    onSubmit({ name: name.trim(), parentId: parentFolder?.id || null, color });
    onClose();
  };

  return (
    <Modal
      title={parentFolder ? `${t('newSubfolder')} · ${parentFolder.name}` : t('newFolder')}
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn onClick={submit} disabled={!name.trim()}>
            {t('create')}
          </Btn>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('folderName')}</label>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`}
          />
        </div>
        <div>
          <label className={`mb-2 block text-xs font-medium ${c.sub}`}>{t('folderColor')}</label>
          <ColorSwatches value={color} onChange={setColor} />
        </div>
      </div>
    </Modal>
  );
}

/** Modal to change an existing folder's HEX color. */
export function FolderColorModal({ folder, onSelect, onClose }) {
  const { c, t } = useApp();
  const [color, setColor] = useState(folder.color || DEFAULT_FOLDER_COLOR);
  return (
    <Modal
      title={`${t('changeColor')} · ${folder.name}`}
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn
            onClick={() => {
              onSelect(color);
              onClose();
            }}
          >
            {t('save')}
          </Btn>
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2.5">
          <span style={{ color }}>
            <IconFolder size={22} />
          </span>
          <span className={`text-sm font-semibold ${c.text}`}>{folder.name}</span>
        </div>
        <ColorSwatches value={color} onChange={setColor} />
      </div>
    </Modal>
  );
}

/** Hierarchical tree picker to move a test OR a folder (blocks circular folder moves). */
export function HierarchicalMoveModal({ itemType, item, onMove, onClose }) {
  const { db, c, t } = useApp();
  const isFolder = itemType === 'folder';
  const currentParentId = isFolder ? item.parentId || null : item.folderId || null;

  // Flatten folder tree in DFS order with depth for indentation
  const flatTree = [];
  const walk = (parentId, depth) => {
    const kids = db.folders
      .filter((f) => (f.parentId || null) === parentId)
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const f of kids) {
      const disabled = isFolder && !canMoveFolder(db.folders, item.id, f.id);
      flatTree.push({ folder: f, depth, disabled });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);

  return (
    <Modal title={`${isFolder ? t('moveFolder') : t('moveToFolder')} · ${item.name}`} onClose={onClose}>
      <div className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
        <button
          type="button"
          onClick={() => {
            onMove(null);
            onClose();
          }}
          className={`flex w-full items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm ${
            currentParentId === null ? c.selectedBox : `${c.border} ${c.cardHover}`
          } ${c.text}`}
        >
          <IconHome size={16} className={c.sub} />
          <span className="flex-1 truncate">{isFolder ? t('rootLevel') : t('unfiled')}</span>
          {currentParentId === null && <IconCheck size={15} className={c.primaryText} />}
        </button>

        {flatTree.map(({ folder, depth, disabled }) => {
          const current = currentParentId === folder.id;
          return (
            <button
              key={folder.id}
              type="button"
              disabled={disabled}
              onClick={() => {
                if (disabled) return;
                onMove(folder.id);
                onClose();
              }}
              style={{ paddingLeft: `${14 + depth * 18}px` }}
              className={`flex w-full items-center gap-2.5 rounded-xl border py-2.5 pr-3.5 text-left text-sm disabled:cursor-not-allowed disabled:opacity-35 ${
                current ? c.selectedBox : `${c.border} ${c.cardHover}`
              } ${c.text}`}
            >
              <span style={{ color: folder.color || DEFAULT_FOLDER_COLOR }} className="flex flex-none">
                <IconFolder size={16} />
              </span>
              <span className="flex-1 truncate">{folder.name}</span>
              {current && <IconCheck size={15} className={c.primaryText} />}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

/** Smart delete folder modal: lets user move contents up OR delete everything inside. */
export function FolderDeleteModal({ folder, onDelete, onClose }) {
  const { db, c, t } = useApp();
  const descendants = getDescendantFolderIds(db.folders, folder.id);
  const subFolderCount = descendants.size - 1;
  const subTestCount = db.tests.filter((x) => x.folderId && descendants.has(x.folderId)).length;
  const hasContents = subFolderCount > 0 || subTestCount > 0;
  const [mode, setMode] = useState('move_up');

  return (
    <Modal
      title={t('deleteFolder')}
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn
            kind="danger"
            onClick={() => {
              onDelete(hasContents ? mode : 'move_up');
              onClose();
            }}
          >
            {t('delete')}
          </Btn>
        </>
      }
    >
      {!hasContents ? (
        <p className="text-sm leading-relaxed">{t('deleteFolderMsg', { name: folder.name })}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm leading-relaxed">
            {t('deleteFolderHasContents', {
              name: folder.name,
              folders: subFolderCount,
              tests: subTestCount,
            })}
          </p>
          <button
            type="button"
            onClick={() => setMode('move_up')}
            className={`flex w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-sm ${
              mode === 'move_up' ? c.selectedBox : `${c.border} ${c.bg}`
            } ${c.text}`}
          >
            <span className="flex-1 font-medium">{t('deleteFolderMoveUp')}</span>
            {mode === 'move_up' && <IconCheck size={16} className={c.primaryText} />}
          </button>
          <button
            type="button"
            onClick={() => setMode('delete_all')}
            className={`flex w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-sm ${
              mode === 'delete_all' ? c.wrongBox : `${c.border} ${c.bg}`
            } ${mode === 'delete_all' ? c.wrongText : c.text}`}
          >
            <span className="flex-1 font-medium">{t('deleteFolderDeleteAll')}</span>
            {mode === 'delete_all' && <IconCheck size={16} className={c.wrongText} />}
          </button>
        </div>
      )}
    </Modal>
  );
}

/** Confirmation modal for generating AI hints & per-option explanations on a saved test. */
export function EnrichTestModal({ test, missingCount, onConfirm, onClose }) {
  const { c, t } = useApp();
  const total = test.questions.length;
  const [mode, setMode] = useState(missingCount > 0 ? 'missing' : 'all');

  return (
    <Modal
      title={t('generateAiTitle')}
      width="max-w-lg"
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn
            onClick={() => {
              onConfirm(mode);
              onClose();
            }}
          >
            <IconSparkles size={15} /> {t('start')}
          </Btn>
        </>
      }
    >
      <p className={`mb-4 text-sm leading-relaxed ${c.sub}`}>{t('generateAiDesc', { name: test.name })}</p>
      <div className="space-y-3">
        <button
          type="button"
          disabled={missingCount === 0}
          onClick={() => setMode('missing')}
          className={`flex w-full items-start gap-3 rounded-2xl border-2 p-4 text-left disabled:cursor-not-allowed disabled:opacity-40 ${
            mode === 'missing' ? c.selectedBox : `${c.border} ${c.bg}`
          }`}
        >
          <span className="flex-1">
            <span className={`block text-sm font-semibold ${c.text}`}>{t('fillMissingOnly')}</span>
            <span className={`mt-0.5 block text-xs ${c.sub}`}>
              {missingCount > 0 ? t('fillMissingDesc', { n: missingCount }) : t('aiAllPresent')}
            </span>
          </span>
          {mode === 'missing' && <IconCheck size={16} className={c.primaryText} />}
        </button>

        <button
          type="button"
          onClick={() => setMode('all')}
          className={`flex w-full items-start gap-3 rounded-2xl border-2 p-4 text-left ${
            mode === 'all' ? c.selectedBox : `${c.border} ${c.bg}`
          }`}
        >
          <span className="flex-1">
            <span className={`block text-sm font-semibold ${c.text}`}>{t('regenerateAll')}</span>
            <span className={`mt-0.5 block text-xs ${c.sub}`}>{t('regenerateAllDesc', { n: total })}</span>
          </span>
          {mode === 'all' && <IconCheck size={16} className={c.primaryText} />}
        </button>
      </div>
    </Modal>
  );
}
