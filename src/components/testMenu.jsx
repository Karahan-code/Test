import {
  IconDownload,
  IconFile,
  IconFileText,
  IconFolder,
  IconHistory,
  IconPencil,
  IconPlay,
  IconSparkles,
  IconTrash,
} from './Icons';

/** Shared menu items for a saved test (sidebar rows + dashboard cards/tiles/list/details). */
export function testMenuItems(test, t, onAction) {
  return [
    { label: t('start'), icon: <IconPlay size={14} />, onClick: () => onAction('start', test) },
    { label: t('generateAiMenu'), icon: <IconSparkles size={15} />, onClick: () => onAction('enrich', test) },
    { label: t('manualTextImportMenu'), icon: <IconFileText size={15} />, onClick: () => onAction('textImport', test) },
    { label: t('editQuestions'), icon: <IconFile size={15} />, onClick: () => onAction('edit', test) },
    { label: t('renameTest'), icon: <IconPencil size={15} />, onClick: () => onAction('rename', test) },
    { label: t('moveTo'), icon: <IconFolder size={15} />, onClick: () => onAction('move', test) },
    { label: t('history'), icon: <IconHistory size={15} />, onClick: () => onAction('history', test) },
    { label: t('exportPackMenu'), icon: <IconDownload size={15} />, onClick: () => onAction('exportPack', test) },
    { divider: true },
    { label: t('deleteTest'), icon: <IconTrash size={15} />, danger: true, onClick: () => onAction('delete', test) },
  ];
}
