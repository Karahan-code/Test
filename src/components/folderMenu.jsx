import { IconFolder, IconFolderPlus, IconPalette, IconPencil, IconTrash } from './Icons';

/** Shared context menu items for a folder (sidebar tree + dashboard cards/tiles/list/details). */
export function folderMenuItems(folder, t, onAction) {
  return [
    { label: t('newSubfolder'), icon: <IconFolderPlus size={15} />, onClick: () => onAction('newSubfolder', folder) },
    { label: t('changeColor'), icon: <IconPalette size={15} />, onClick: () => onAction('colorFolder', folder) },
    { label: t('renameFolder'), icon: <IconPencil size={15} />, onClick: () => onAction('renameFolder', folder) },
    { label: t('moveFolder'), icon: <IconFolder size={15} />, onClick: () => onAction('moveFolder', folder) },
    { divider: true },
    { label: t('deleteFolder'), icon: <IconTrash size={15} />, danger: true, onClick: () => onAction('deleteFolder', folder) },
  ];
}
