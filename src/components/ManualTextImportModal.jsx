import { useMemo, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconCheck, IconChevron, IconCopy, IconFileText } from './Icons';
import { buildManualPromptTemplate, parseManualHintText } from '../textHintParser';
import { playClick, playComplete } from '../sound';

export function ManualTextImportModal({ title, questions, onApply, onClose }) {
  const { c, t, lang, toast } = useApp();
  const [raw, setRaw] = useState('');
  const [overwrite, setOverwrite] = useState(false);
  const [showMismatches, setShowMismatches] = useState(false);
  const [copied, setCopied] = useState(false);

  const parsed = useMemo(() => parseManualHintText(raw, questions || []), [raw, questions]);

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
    onApply(parsed.matched, { overwrite });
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
      title={`${t('manualTextImportTitle')}${title ? ` · ${title}` : ''}`}
      width="max-w-3xl"
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn onClick={apply} disabled={parsed.matchedCount === 0}>
            <IconCheck size={15} /> {t('applyTextImport', { n: parsed.matchedCount })}
          </Btn>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={`text-sm ${c.sub}`}>{t('manualTextImportDesc')}</p>
          <Btn kind="outline" className="!px-3.5 !py-1.5 text-xs" onClick={copyPrompt}>
            {copied ? <IconCheck size={14} className={c.correctText} /> : <IconCopy size={14} />}
            {copied ? t('copied') : t('copyPromptTemplate')}
          </Btn>
        </div>

        <textarea
          rows={11}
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
