import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconCheck, IconFolderOpen, IconSparkles, IconWrench } from './Icons';
import { playClick, playComplete } from '../sound';
import { getQuestionIssues } from '../utils';

/**
 * Targeted Re-Scan & Repair Modal:
 * 1. Auto-selects broken questions on a saved test (letting user toggle any question manually).
 * 2. Uses test.sourcePdfPath if still on disk, or lets user pick the source PDF.
 * 3. Re-parses ONLY the selected question numbers (Local MuPDF + optional Smart AI page-crop repair).
 * 4. Shows Before / After diff preview before applying — preserving 100% of untouched questions,
 *    hints, explanations, notes, bookmarks, mistake stats, and attempt history.
 */
export function RescanRepairModal({ test, onApply, onClose }) {
  const { api, c, t, aiEnabled, aiConfig, toast } = useApp();
  const questions = test?.questions || [];

  const expectedMinOpts = useMemo(() => {
    const c4 = questions.filter((q) => !q.isCancelled && (q.options?.length || 0) >= 4).length;
    return c4 >= Math.ceil(questions.length * 0.5) ? 4 : 2;
  }, [questions]);

  const flaggedMap = useMemo(() => {
    const map = new Map();
    questions.forEach((q, idx) => {
      const issues = getQuestionIssues(q, expectedMinOpts);
      if (issues.length > 0) map.set(idx, issues);
    });
    return map;
  }, [questions, expectedMinOpts]);

  const [selectedIdxs, setSelectedIdxs] = useState(() => new Set(flaggedMap.keys()));
  const [pdfPath, setPdfPath] = useState(test?.sourcePdfPath || '');
  const [pdfExists, setPdfExists] = useState(false);
  const [useAi, setUseAi] = useState(false);
  const [phase, setPhase] = useState('select'); // 'select' | 'scanning' | 'preview'
  const [diffs, setDiffs] = useState([]); // [{ idx, oldQ, newQ, accept: true }]
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    if (!pdfPath) {
      setPdfExists(false);
      return;
    }
    api.checkFileExists?.(pdfPath).then((ok) => {
      if (alive) setPdfExists(Boolean(ok));
    });
    return () => {
      alive = false;
    };
  }, [api, pdfPath]);

  const pickPdf = async () => {
    playClick();
    const res = await api.pickPdfFile?.();
    if (res?.ok && res.filePath) {
      setPdfPath(res.filePath);
      setPdfExists(true);
      setError('');
    }
  };

  const toggleIdx = (idx) => {
    playClick();
    setSelectedIdxs((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const runRescan = async () => {
    if (!pdfPath || !pdfExists || !selectedIdxs.size) return;
    setPhase('scanning');
    setError('');
    try {
      const indices = [...selectedIdxs].sort((a, b) => a - b);
      const questionNumbers = indices.map((i) => i + 1);
      const res = await api.rescanPdfQuestions({
        filePath: pdfPath,
        questionNumbers,
        bookletIndex: test.sourceBookletIndex || 0,
        bookletLabel: test.sourceBookletLabel || '',
        useAi: useAi && aiEnabled,
        ai: useAi && aiEnabled ? aiConfig : null,
      });
      if (!res?.ok) {
        setError(String(res?.error || t('errParse')));
        setPhase('select');
        return;
      }
      const repairedMap = res.repaired || {};
      const list = [];
      for (const idx of indices) {
        const num = idx + 1;
        const cand = repairedMap[num];
        if (cand) {
          list.push({
            idx,
            num,
            oldQ: questions[idx],
            newQ: { ...cand, id: questions[idx].id },
            accept: true,
          });
        }
      }
      if (!list.length) {
        setError(t('rescanNothingFound'));
        setPhase('select');
        return;
      }
      setDiffs(list);
      setPhase('preview');
    } catch (err) {
      setError(String(err.message || err));
      setPhase('select');
    }
  };

  const applyAccepted = () => {
    const accepted = diffs.filter((d) => d.accept).map((d) => d.newQ);
    if (!accepted.length) return;
    onApply(accepted, { sourcePdfPath: pdfPath });
    playComplete();
    toast(t('rescanAppliedToast', { n: accepted.length }));
    onClose();
  };

  const acceptedCount = diffs.filter((d) => d.accept).length;

  return (
    <Modal
      title={`${t('rescanTitle')} · ${test.name}`}
      width="max-w-3xl"
      onClose={onClose}
      footer={
        phase === 'preview' ? (
          <>
            <Btn kind="outline" onClick={() => setPhase('select')}>
              {t('back')}
            </Btn>
            <Btn onClick={applyAccepted} disabled={acceptedCount === 0}>
              <IconCheck size={15} /> {t('rescanApplyBtn', { n: acceptedCount })}
            </Btn>
          </>
        ) : (
          <>
            <Btn kind="outline" onClick={onClose}>
              {t('cancel')}
            </Btn>
            <Btn onClick={runRescan} disabled={phase === 'scanning' || !pdfExists || selectedIdxs.size === 0}>
              <IconWrench size={15} /> {t('rescanStartBtn', { n: selectedIdxs.size })}
            </Btn>
          </>
        )
      }
    >
      {phase === 'scanning' ? (
        <div className="flex flex-col items-center gap-3 py-16">
          <div className={`h-8 w-8 rounded-full border-2 spin ${c.border} ${c.spinnerTop}`} />
          <p className={`text-sm font-medium ${c.text}`}>{t('rescanWorking')}</p>
        </div>
      ) : phase === 'preview' ? (
        <div className="space-y-4">
          <p className={`text-sm ${c.sub}`}>{t('rescanPreviewDesc')}</p>
          {diffs.map((d, i) => (
            <div key={d.oldQ.id} className={`rounded-2xl border p-4 ${c.bg} ${d.accept ? c.primaryBorder : c.border}`}>
              <div className="mb-3 flex items-center justify-between">
                <span className={`text-sm font-bold ${c.text}`}>{t('questionN', { n: d.num })}</span>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setDiffs((prev) => prev.map((x, idx) => (idx === i ? { ...x, accept: !x.accept } : x)));
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                    d.accept ? c.badgeFree : c.outlineBtn
                  }`}
                >
                  {d.accept && <IconCheck size={12} />}
                  {d.accept ? t('rescanAccepted') : t('rescanSkipped')}
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className={`rounded-xl border p-3 text-xs ${c.wrongBox}`}>
                  <div className={`mb-1 font-bold uppercase ${c.wrongText}`}>{t('rescanBefore')}</div>
                  <p className={`whitespace-pre-line font-medium ${c.text}`}>{d.oldQ.text || '—'}</p>
                  <div className={`mt-2 space-y-0.5 ${c.sub}`}>
                    {(d.oldQ.options || []).map((o) => (
                      <div key={o.key}>
                        <b>{o.key})</b> {o.text || '∅'}
                      </div>
                    ))}
                  </div>
                </div>
                <div className={`rounded-xl border p-3 text-xs ${c.correctBox}`}>
                  <div className={`mb-1 font-bold uppercase ${c.correctText}`}>{t('rescanAfter')}</div>
                  <p className={`whitespace-pre-line font-medium ${c.text}`}>{d.newQ.text || '—'}</p>
                  <div className={`mt-2 space-y-0.5 ${c.text}`}>
                    {(d.newQ.options || []).map((o) => (
                      <div key={o.key}>
                        <b>{o.key})</b> {o.text || '∅'}
                        {d.newQ.correct === o.key && <span className={`ml-1 font-bold ${c.correctText}`}>✓</span>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          <p className={`text-sm ${c.sub}`}>{t('rescanSelectDesc')}</p>

          {/* Source PDF Bar */}
          <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${c.bg} ${c.border}`}>
            <div className="min-w-0 flex-1">
              <div className={`text-[11px] font-semibold uppercase tracking-wider ${c.sub}`}>{t('sourcePdfLabel')}</div>
              <div className={`truncate text-xs font-medium ${pdfExists ? c.text : c.wrongText}`}>
                {pdfPath ? (pdfExists ? pdfPath : `${pdfPath} (${t('fileNotFound')})`) : t('sourcePdfNotLinked')}
              </div>
            </div>
            <Btn kind="outline" className="!px-3 !py-1.5 text-xs" onClick={pickPdf}>
              <IconFolderOpen size={14} /> {t('selectSourcePdf')}
            </Btn>
          </div>

          {aiEnabled && (
            <button
              type="button"
              onClick={() => {
                playClick();
                setUseAi((v) => !v);
              }}
              className={`flex w-full items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium ${
                useAi ? c.selectedBox : `${c.border} ${c.bg}`
              } ${c.text}`}
            >
              <IconSparkles size={15} className={useAi ? c.primaryText : c.sub} />
              <span className="flex-1">{t('rescanUseAiFallback')}</span>
              {useAi && <IconCheck size={14} className={c.primaryText} />}
            </button>
          )}

          {/* Question Selector Grid */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className={`font-semibold ${c.text}`}>
                {t('rescanDetectedCount', { n: flaggedMap.size, total: questions.length })}
              </span>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setSelectedIdxs(new Set(flaggedMap.keys()));
                  }}
                  className={`hover:underline ${c.primaryText}`}
                >
                  {t('rescanSelectBrokenOnly')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setSelectedIdxs(new Set(questions.map((_, i) => i)));
                  }}
                  className={`hover:underline ${c.sub}`}
                >
                  {t('selectAll')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setSelectedIdxs(new Set());
                  }}
                  className={`hover:underline ${c.sub}`}
                >
                  {t('clearSelection')}
                </button>
              </div>
            </div>

            <div className={`grid max-h-60 grid-cols-5 gap-2 overflow-y-auto rounded-xl border p-3 sm:grid-cols-8 ${c.border} ${c.bg}`}>
              {questions.map((q, idx) => {
                const isFlagged = flaggedMap.has(idx);
                const checked = selectedIdxs.has(idx);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => toggleIdx(idx)}
                    title={isFlagged ? flaggedMap.get(idx).join(', ') : t('questionN', { n: idx + 1 })}
                    className={`relative flex h-9 items-center justify-center rounded-xl border text-xs font-bold tabular-nums transition-colors ${
                      checked
                        ? c.primaryBtn
                        : isFlagged
                          ? c.warnBox
                          : `${c.card} ${c.border} ${c.text}`
                    }`}
                  >
                    {idx + 1}
                    {isFlagged && !checked && (
                      <span style={{ backgroundColor: '#F59E0B' }} className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {error && <div className={`rounded-xl border px-3.5 py-2.5 text-xs ${c.wrongBox} ${c.wrongText}`}>{error}</div>}
        </div>
      )}
    </Modal>
  );
}
