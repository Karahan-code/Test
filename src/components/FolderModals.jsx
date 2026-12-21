import { useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconCheck, IconHome, IconSparkles } from './Icons';
import { FOLDER_ICONS, FolderIcon } from './FolderIcons';
import { playClick } from '../sound';
import {
  canMoveFolder,
  DEFAULT_FOLDER_COLOR,
  FOLDER_COLORS,
  getDescendantFolderIds,
  getFolderIconColor,
  hexToRgba,
} from '../utils';

/** 10-color explicit HEX swatch picker + optional custom HEX color picker (no CSS variables). */
export function ColorSwatches({ value, onChange, allowCustom = true }) {
  const { c, lang, themeName } = useApp();
  const safeVal = /^#[0-9A-Fa-f]{6}$/.test(value || '') ? value : DEFAULT_FOLDER_COLOR;
  const activeRing =
    themeName === 'dark'
      ? 'ring-2 ring-[#FFFFFF] ring-offset-2 ring-offset-[#1E1F22]'
      : 'ring-2 ring-[#202124] ring-offset-2 ring-offset-[#FFFFFF]';
  const isCustom = !FOLDER_COLORS.some((col) => col.hex.toLowerCase() === safeVal.toLowerCase());

  return (
    <div className="flex flex-wrap items-center gap-2">
      {FOLDER_COLORS.map((col) => {
        const active = safeVal.toLowerCase() === col.hex.toLowerCase();
        return (
          <button
            key={col.hex}
            type="button"
            title={lang === 'tr' ? col.nameTr : col.nameEn}
            onClick={() => {
              playClick();
              onChange(col.hex);
            }}
            style={{ backgroundColor: col.hex }}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition-transform hover:scale-110 ${
              active ? activeRing : ''
            }`}
          >
            {active && <IconCheck size={14} className="text-[#FFFFFF]" />}
          </button>
        );
      })}
      {allowCustom && (
        <label
          title={lang === 'tr' ? 'Özel HEX rengi seç' : 'Pick custom HEX color'}
          className={`relative flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold ${
            isCustom ? c.selectedBox : `${c.border} ${c.bg}`
          } ${c.text}`}
        >
          <span
            style={{ backgroundColor: safeVal }}
            className="h-3.5 w-3.5 rounded-full border border-[#00000033]"
          />
          <span className="font-mono uppercase">{safeVal}</span>
          <input
            type="color"
            value={safeVal}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="absolute inset-0 cursor-pointer opacity-0"
          />
        </label>
      )}
    </div>
  );
}

/** Curated 24-icon grid selector for folders. */
export function FolderIconPicker({ value, iconColor, accentColor, onChange }) {
  const { c, lang } = useApp();
  const activeId = value || 'folder';

  return (
    <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
      {FOLDER_ICONS.map((ic) => {
        const active = activeId === ic.id;
        return (
          <button
            key={ic.id}
            type="button"
            title={lang === 'tr' ? ic.labelTr : ic.labelEn}
            onClick={() => {
              playClick();
              onChange(ic.id);
            }}
            style={
              active
                ? {
                    borderColor: accentColor,
                    backgroundColor: hexToRgba(accentColor, 0.16),
                    color: iconColor,
                  }
                : undefined
            }
            className={`flex h-10 items-center justify-center rounded-xl border transition-all duration-150 ${
              active ? 'scale-105 shadow-sm' : `${c.border} ${c.bg} ${c.sub} ${c.cardHover}`
            }`}
          >
            <FolderIcon icon={ic.id} size={18} />
          </button>
        );
      })}
    </div>
  );
}

/** Shared preview + icon + dual color editor block used in Create & Customize modals. */
function FolderAppearanceFields({
  namePreview,
  color,
  setColor,
  icon,
  setIcon,
  matchIconColor,
  setMatchIconColor,
  customIconColor,
  setCustomIconColor,
}) {
  const { c, t } = useApp();
  const effectiveIconColor = matchIconColor ? color : customIconColor || color;

  return (
    <div className="space-y-4">
      {/* Live mini preview card matching Dashboard folder card styling */}
      <div
        style={{
          borderTopWidth: 2,
          borderTopColor: color,
          borderColor: hexToRgba(color, 0.45),
          boxShadow: `0 6px 20px ${hexToRgba(color, 0.16)}`,
        }}
        className={`flex items-center gap-3 rounded-2xl border p-3.5 ${c.bg}`}
      >
        <div
          style={{ backgroundColor: hexToRgba(color, 0.15), color: effectiveIconColor }}
          className="flex h-10 w-10 flex-none items-center justify-center rounded-xl"
        >
          <FolderIcon icon={icon} size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className={`truncate text-sm font-semibold ${c.text}`}>{namePreview || t('folderName')}</div>
          <div className={`text-[11px] ${c.sub}`}>{t('folderPreviewHint')}</div>
        </div>
      </div>

      {/* 24 Curated Icons */}
      <div>
        <label className={`mb-2 block text-xs font-medium ${c.sub}`}>{t('folderIconLabel')}</label>
        <FolderIconPicker
          value={icon}
          iconColor={effectiveIconColor}
          accentColor={color}
          onChange={setIcon}
        />
      </div>

      {/* Folder Accent Color */}
      <div>
        <label className={`mb-2 block text-xs font-medium ${c.sub}`}>{t('folderColor')}</label>
        <ColorSwatches value={color} onChange={setColor} />
      </div>

      {/* Icon Color (Match Folder Color toggle or independent HEX color) */}
      <div className={`rounded-xl border p-3 ${c.border} ${c.bg}`}>
        <div className="flex items-center justify-between gap-3">
          <span className={`text-xs font-medium ${c.text}`}>{t('iconColorLabel')}</span>
          <label className={`inline-flex cursor-pointer items-center gap-2 text-xs ${c.sub}`}>
            <input
              type="checkbox"
              checked={matchIconColor}
              onChange={(e) => {
                playClick();
                setMatchIconColor(e.target.checked);
              }}
              className="h-3.5 w-3.5 accent-[#4285F4]"
            />
            <span>{t('matchFolderColor')}</span>
          </label>
        </div>
        {!matchIconColor && (
          <div className="mt-3">
            <ColorSwatches value={customIconColor} onChange={setCustomIconColor} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Modal to create a root folder or subfolder with name, 24-icon picker, and dual color controls. */
export function FolderCreateModal({ parentFolder, onSubmit, onClose }) {
  const { c, t } = useApp();
  const [name, setName] = useState('');
  const [color, setColor] = useState(parentFolder?.color || DEFAULT_FOLDER_COLOR);
  const [icon, setIcon] = useState(parentFolder?.icon || 'folder');
  const [matchIconColor, setMatchIconColor] = useState(!parentFolder?.iconColor);
  const [customIconColor, setCustomIconColor] = useState(parentFolder?.iconColor || parentFolder?.color || DEFAULT_FOLDER_COLOR);

  const submit = () => {
    if (!name.trim()) return;
    onSubmit({
      name: name.trim(),
      parentId: parentFolder?.id || null,
      color,
      icon,
      iconColor: matchIconColor ? '' : customIconColor,
    });
    onClose();
  };

  return (
    <Modal
      title={parentFolder ? `${t('newSubfolder')} · ${parentFolder.name}` : t('newFolder')}
      width="max-w-lg"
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
        <FolderAppearanceFields
          namePreview={name}
          color={color}
          setColor={setColor}
          icon={icon}
          setIcon={setIcon}
          matchIconColor={matchIconColor}
          setMatchIconColor={setMatchIconColor}
          customIconColor={customIconColor}
          setCustomIconColor={setCustomIconColor}
        />
      </div>
    </Modal>
  );
}

/** Modal to customize an existing folder's icon, folder accent color, and icon color. */
export function FolderColorModal({ folder, onSelect, onClose }) {
  const { t } = useApp();
  const [color, setColor] = useState(folder.color || DEFAULT_FOLDER_COLOR);
  const [icon, setIcon] = useState(folder.icon || 'folder');
  const [matchIconColor, setMatchIconColor] = useState(!folder.iconColor);
  const [customIconColor, setCustomIconColor] = useState(getFolderIconColor(folder));

  return (
    <Modal
      title={`${t('customizeFolder')} · ${folder.name}`}
      width="max-w-lg"
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn
            onClick={() => {
              onSelect({
                color,
                icon,
                iconColor: matchIconColor ? '' : customIconColor,
              });
              onClose();
            }}
          >
            {t('save')}
          </Btn>
        </>
      }
    >
      <FolderAppearanceFields
        namePreview={folder.name}
        color={color}
        setColor={setColor}
        icon={icon}
        setIcon={setIcon}
        matchIconColor={matchIconColor}
        setMatchIconColor={setMatchIconColor}
        customIconColor={customIconColor}
        setCustomIconColor={setCustomIconColor}
      />
    </Modal>
  );
}

/** Hierarchical tree picker to move a test, multiple tests, OR a folder (blocks circular folder moves). */
export function HierarchicalMoveModal({ itemType, item, count = 1, onMove, onClose }) {
  const { db, c, t } = useApp();
  const isFolder = itemType === 'folder';
  const isBulkTests = itemType === 'tests';
  const currentParentId = isBulkTests ? '__bulk' : isFolder ? item.parentId || null : item.folderId || null;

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

  const title = isBulkTests
    ? `${t('moveToFolder')} · ${t('selectedCount', { n: count })}`
    : `${isFolder ? t('moveFolder') : t('moveToFolder')} · ${item.name}`;

  return (
    <Modal title={title} onClose={onClose}>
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
              <span style={{ color: getFolderIconColor(folder) }} className="flex flex-none">
                <FolderIcon icon={folder.icon} size={16} />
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
