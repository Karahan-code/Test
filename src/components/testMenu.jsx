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
  IconWrench,
} from './Icons';
import { getTestHintCoverage } from '../utils';

/** Shared menu items for a saved test (sidebar rows + dashboard cards/tiles/list/details). */
export function testMenuItems(test, t, onAction, { hasInProgress = false } = {}) {
  const cov = getTestHintCoverage(test);
  return [
    hasInProgress && { label: t('resumeTestBtn'), icon: <IconPlay size={14} />, onClick: () => onAction('resume', test) },
    { label: hasInProgress ? t('startFreshBtn') : t('start'), icon: <IconPlay size={14} />, onClick: () => onAction('start', test) },
    { label: t('generateAiMenu'), icon: <IconSparkles size={15} />, onClick: () => onAction('enrich', test) },
    {
      label: cov.hasAny ? t('editHintsTextMenu') : t('manualTextImportMenu'),
      icon: <IconFileText size={15} />,
      onClick: () => onAction('textImport', test, { editMode: cov.hasAny }),
    },
    { label: t('rescanMenu'), icon: <IconWrench size={15} />, onClick: () => onAction('rescan', test) },
    { label: t('editQuestions'), icon: <IconFile size={15} />, onClick: () => onAction('edit', test) },
    { label: t('renameTest'), icon: <IconPencil size={15} />, onClick: () => onAction('rename', test) },
    { label: t('moveTo'), icon: <IconFolder size={15} />, onClick: () => onAction('move', test) },
    { label: t('history'), icon: <IconHistory size={15} />, onClick: () => onAction('history', test) },
    { label: t('exportPackMenu'), icon: <IconDownload size={15} />, onClick: () => onAction('exportPack', test) },
    { divider: true },
    { label: t('deleteTest'), icon: <IconTrash size={15} />, danger: true, onClick: () => onAction('delete', test) },
  ];
}
