import { useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconCheck, IconChevron, IconCopy, IconFileText, IconSearch, IconTrash } from './Icons';
import { buildManualPromptTemplate, parseManualHintText, serializeHintsToText } from '../textHintParser';
import { getTestHintCoverage } from '../utils';
import { playClick, playComplete } from '../sound';

export function ManualTextImportModal({ title, questions, editMode: forcedEditMode, onApply, onRemoveHints, onClose }) {
  const { c, t, lang, toast } = useApp();
  const hasExisting = useMemo(() => getTestHintCoverage({ questions }).hasAny, [questions]);
  const isEditMode = forcedEditMode !== undefined ? forcedEditMode : hasExisting;

  const [raw, setRaw] = useState(() => (isEditMode ? serializeHintsToText(questions || [], lang) : ''));
  const [overwrite, setOverwrite] = useState(() => isEditMode);
  const [showMismatches, setShowMismatches] = useState(false);
  const [copied, setCopied] = useState(false);
  const [findText, setFindText] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const textareaRef = useRef(null);

  const parsed = useMemo(() => parseManualHintText(raw, questions || []), [raw, questions]);

  const jumpToQuestion = (qNum) => {
    const el = textareaRef.current;
    if (!el || !qNum) return;
    playClick();
    const re = new RegExp(`(?:^|\\n)\\s*(?:[#>*_\\s]*)(?:(?:soru|question|q)\\s*)?${qNum}\\s*[.):\\-]`, 'i');
    const m = re.exec(raw);
    if (!m) return;
    const pos = m.index === 0 ? 0 : m.index + 1;
    el.focus();
    el.setSelectionRange(pos, Math.min(raw.length, pos + 40));
    const linesBefore = raw.slice(0, pos).split('\n').length;
    el.scrollTop = Math.max(0, (linesBefore - 2) * 19);
  };

  const jumpToSearch = (term) => {
    const el = textareaRef.current;
    const q = String(term || '').trim().toLowerCase();
    if (!el || !q) return;
    const idx = raw.toLowerCase().indexOf(q);
    if (idx < 0) return;
    el.focus();
    el.setSelectionRange(idx, idx + q.length);
    const linesBefore = raw.slice(0, idx).split('\n').length;
    el.scrollTop = Math.max(0, (linesBefore - 3) * 19);
  };

  const copyPrompt = async () => {
    playClick();
    const tpl = buildManualPromptTemplate(questions || [], lang);
    try {
      await navigator.clipboard.writeText(tpl);
      setCopied(true);
      toast(t('promptTemplateCopied'));
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast(t('copyFailed'));
    }
  };

  const apply = () => {
    if (!parsed.matchedCount) return;
    onApply(parsed.matched, { overwrite, allowClear: isEditMode && overwrite });
    playComplete();
    toast(t('textImportApplied', { n: parsed.matchedCount }));
    onClose();
  };

  const placeholder =
    lang === 'tr'
      ? `1. III. Selim dönemi ıslahatlarından olmayan hangisidir?\n\nİpucu: ...\nGenel Açıklama: ...\nŞıkların Nedeni:\nA) Yanlış: ...\nB) Doğru: ...\nC) Yanlış: ...\nD) Yanlış: ...\nE) Yanlış: ...`
      : `1. Which reform was NOT introduced during the reign of Selim III?\n\nHint: ...\nGeneral Explanation: ...\nOption Explanations:\nA) Wrong: ...\nB) Correct: ...\nC) Wrong: ...\nD) Wrong: ...\nE) Wrong: ...`;

  return (
    <Modal
      title={`${isEditMode ? t('editHintsTextTitle') : t('manualTextImportTitle')}${title ? ` · ${title}` : ''}`}
      width="max-w-3xl"
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            {hasExisting && onRemoveHints && (
              <Btn
                kind="outline"
                onClick={() => {
                  playClick();
                  setConfirmRemove((v) => !v);
                }}
                className={c.dangerText}
              >
                <IconTrash size={14} /> {t('removeHintsBtn')}
              </Btn>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Btn kind="outline" onClick={onClose}>
              {t('cancel')}
            </Btn>
            <Btn onClick={apply} disabled={parsed.matchedCount === 0}>
              <IconCheck size={15} /> {t('applyTextImport', { n: parsed.matchedCount })}
            </Btn>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`text-sm ${c.sub}`}>
            {isEditMode ? t('editHintsTextDesc') : t('manualTextImportDesc')}
          </p>
          <Btn kind="outline" className="!px-3.5 !py-1.5 text-xs" onClick={copyPrompt}>
            {copied ? <IconCheck size={14} className={c.correctText} /> : <IconCopy size={14} />}
            {copied ? t('copied') : t('copyPromptTemplate')}
          </Btn>
        </div>

        {/* Question Jump & Text Search Bar (great for 60+ question tests) */}
        {(questions?.length || 0) > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) jumpToQuestion(Number(e.target.value));
              }}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium outline-none ${c.input}`}
            >
              <option value="">{t('jumpToQuestion')}</option>
              {(questions || []).map((qq, idx) => (
                <option key={qq.id || idx} value={idx + 1}>
                  {t('questionN', { n: idx + 1 })} — {String(qq.text || '').replace(/\s+/g, ' ').slice(0, 42)}
                </option>
              ))}
            </select>
            <div className="relative min-w-[180px] flex-1">
              <IconSearch size={13} className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${c.sub}`} />
              <input
                value={findText}
                onChange={(e) => setFindText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && jumpToSearch(findText)}
                placeholder={t('findInHintsPlaceholder')}
                className={`w-full rounded-xl border py-1.5 pl-8 pr-3 text-xs outline-none ${c.input}`}
              />
            </div>
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={12}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          className={`w-full resize-y rounded-xl border px-3.5 py-3 font-mono text-xs leading-relaxed outline-none ${c.input}`}
        />

        {/* Live Match Preview */}
        {raw.trim().length > 0 && (
          <div className={`rounded-xl border px-4 py-3 text-xs ${parsed.matchedCount > 0 ? c.correctBox : c.warnBox}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className={`flex items-center gap-2 font-semibold ${parsed.matchedCount > 0 ? c.correctText : ''}`}>
                <IconFileText size={15} />
                <span>
                  {t('textImportPreview', {
                    matched: parsed.matchedCount,
                    total: parsed.totalQuestions,
                    hints: parsed.hintsCount,
                    expl: parsed.explanationsCount,
                    opts: parsed.optionExplanationsCount,
                  })}
                </span>
              </div>
              {parsed.unmatchedBlocks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowMismatches((v) => !v)}
                  className={`inline-flex items-center gap-1 font-medium underline ${c.text}`}
                >
                  {t('unmatchedBlocksCount', { n: parsed.unmatchedBlocks.length })}
                  <IconChevron size={13} className={`transition-transform ${showMismatches ? 'rotate-90' : ''}`} />
                </button>
              )}
            </div>
            {showMismatches && parsed.unmatchedBlocks.length > 0 && (
              <div className={`mt-2.5 space-y-1 border-t pt-2 ${c.border} ${c.sub}`}>
                {parsed.unmatchedBlocks.map((b, idx) => (
                  <div key={idx} className="truncate">
                    #{b.number}: {b.stem || b.hint || b.explanation}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {confirmRemove && hasExisting && onRemoveHints && (
          <div className={`pop rounded-xl border p-3.5 space-y-2.5 ${c.wrongBox}`}>
            <div className={`text-xs font-bold ${c.dangerText}`}>{t('removeHintsConfirmTitle')}</div>
            <p className={`text-xs ${c.sub}`}>{t('removeHintsPreserveNotes')}</p>
            <div className="flex flex-wrap gap-2">
              <Btn
                kind="outline"
                className="!px-3 !py-1.5 text-xs"
                onClick={() => {
                  onRemoveHints('hints_only');
                  onClose();
                }}
              >
                {t('removeHintsOnlyBtn')}
              </Btn>
              <Btn
                kind="danger"
                className="!px-3 !py-1.5 text-xs"
                onClick={() => {
                  onRemoveHints('all');
                  onClose();
                }}
              >
                <IconTrash size={13} /> {t('removeHintsAndExplBtn')}
              </Btn>
              <Btn kind="outline" className="!px-3 !py-1.5 text-xs" onClick={() => setConfirmRemove(false)}>
                {t('cancel')}
              </Btn>
            </div>
          </div>
        )}

        {/* Merge Mode Toggle */}
        <div>
          <div className={`mb-2 text-xs font-medium ${c.sub}`}>{t('mergeModeLabel')}</div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                playClick();
                setOverwrite(false);
              }}
              className={`flex items-center justify-between rounded-xl border-2 px-3.5 py-2.5 text-left text-xs font-medium ${
                !overwrite ? c.selectedBox : `${c.border} ${c.bg}`
              } ${c.text}`}
            >
              <span>{t('fillMissingOnly')}</span>
              {!overwrite && <IconCheck size={15} className={c.primaryText} />}
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                setOverwrite(true);
              }}
              className={`flex items-center justify-between rounded-xl border-2 px-3.5 py-2.5 text-left text-xs font-medium ${
                overwrite ? c.selectedBox : `${c.border} ${c.bg}`
              } ${c.text}`}
            >
              <span>{t('overwriteExisting')}</span>
              {overwrite && <IconCheck size={15} className={c.primaryText} />}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
