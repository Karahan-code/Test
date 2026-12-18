import { useState } from 'react';
import { useApp } from '../i18n';
import { Btn, TopControls } from '../components/ui';
import { IconCheck, IconChevron, IconRefresh, IconX, IconHome, IconPlay } from '../components/Icons';
import { fmt2, formatDuration } from '../utils';

function Metric({ label, value, tone, big }) {
  const { c } = useApp();
  const toneCls = { correct: c.correctBox, wrong: c.wrongBox, blank: `${c.card} ${c.border}`, net: `${c.card} ${c.border}`, score: c.selectedBox }[tone];
  const valCls = { correct: c.correctText, wrong: c.wrongText, blank: c.text, net: c.text, score: c.primaryText }[tone];
  return (
    <div className={`rounded-2xl border p-5 ${toneCls} ${big ? 'col-span-2 md:col-span-1' : ''}`}>
      <div className={`text-xs font-semibold uppercase tracking-wider ${c.sub}`}>{label}</div>
      <div className={`mt-2 font-bold tabular-nums ${big ? 'text-4xl' : 'text-3xl'} ${valCls}`}>{value}</div>
    </div>
  );
}

export function ResultsView({ result, onRetry, onRetake, onDashboard }) {
  const { c, t, lang } = useApp();
  const { attempt, questions, testName } = result;
  const [open, setOpen] = useState({});

  const toRetry = questions.filter((q) => attempt.answers[q.id] !== q.correct || !attempt.answers[q.id]);
  const status = (q) => {
    const a = attempt.answers[q.id];
    if (!a || !q.correct) return 'blank';
    return a === q.correct ? 'correct' : 'wrong';
  };

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between px-8 pb-3 pt-5">
        <div className="min-w-0">
          <h1 className={`text-2xl font-bold tracking-tight ${c.text}`}>{t('results')}</h1>
          <p className={`mt-0.5 truncate text-sm ${c.sub}`}>
            {testName} · {attempt.mode === 'exam' ? t('examMode') : t('studyMode')}
            {attempt.kind === 'retry' ? ` · ${t('reviewSession')}` : ''} · {t('duration')} {formatDuration(attempt.durationSec)}
          </p>
        </div>
        <TopControls />
      </header>

      <div className="flex-1 overflow-y-auto px-8 pb-10">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
            <Metric tone="correct" label={t('totalCorrect')} value={attempt.correct} />
            <Metric tone="wrong" label={t('totalWrong')} value={attempt.wrong} />
            <Metric tone="blank" label={t('totalBlank')} value={attempt.blank} />
            <Metric tone="net" label={t('netScore')} value={fmt2(attempt.net)} />
            <Metric tone="score" big label={t('scoreOf100')} value={fmt2(attempt.score)} />
          </div>
          <p className={`text-xs ${c.sub}`}>{t('formulaNote')}</p>

          <div className="flex flex-wrap gap-3">
            <Btn onClick={() => onRetry(toRetry)} disabled={toRetry.length === 0} title={toRetry.length === 0 ? t('retryNone') : ''}>
              <IconRefresh size={16} /> {t('retryWrong')} ({toRetry.length})
            </Btn>
            <Btn kind="outline" onClick={onRetake}>
              <IconPlay size={13} /> {t('retake')}
            </Btn>
            <Btn kind="outline" onClick={onDashboard}>
              <IconHome size={16} /> {t('toDashboard')}
            </Btn>
          </div>
          {toRetry.length === 0 && <p className={`text-sm ${c.correctText}`}>{t('retryNone')}</p>}

          <div>
            <h2 className={`mb-3 text-lg font-semibold ${c.text}`}>{t('breakdown')}</h2>
            <div className="space-y-3">
              {questions.map((q, i) => {
                const st = status(q);
                const a = attempt.answers[q.id];
                const isOpen = !!open[q.id];
                const box = st === 'correct' ? c.correctBox : st === 'wrong' ? c.wrongBox : `${c.card} ${c.border}`;
                return (
                  <div key={q.id} className={`selectable rounded-2xl border ${box}`}>
                    <button
                      onClick={() => setOpen((o) => ({ ...o, [q.id]: !o[q.id] }))}
                      className="flex w-full items-start gap-3 px-5 py-4 text-left"
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full text-[#FFFFFF] ${
                          st === 'correct' ? c.correctBg : st === 'wrong' ? c.wrongBg : c.primaryBg
                        }`}
                      >
                        {st === 'correct' ? <IconCheck size={14} /> : st === 'wrong' ? <IconX size={14} /> : <span className="text-xs font-bold">–</span>}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className={`text-sm font-semibold leading-snug ${c.text}`}>
                          {i + 1}. {q.text}
                        </div>
                        <div className={`mt-1 text-xs ${c.sub}`}>
                          {t('yourAnswer')}: <b className={c.text}>{a || t('blankAnswer')}</b> · {t('correctAnswer')}:{' '}
                          <b className={c.correctText}>{q.correct || '—'}</b>
                        </div>
                      </div>
                      <IconChevron size={16} className={`mt-1 flex-none ${c.sub} transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                    </button>
                    {isOpen && (
                      <div className={`space-y-2 border-t px-5 py-4 ${c.border}`}>
                        {q.options.map((o) => {
                          const right = o.key === q.correct;
                          const mine = o.key === a;
                          const cls = right ? c.correctBox : mine ? c.wrongBox : `${c.bg} ${c.border}`;
                          return (
                            <div key={o.key} className={`rounded-xl border px-4 py-2.5 ${cls}`}>
                              <div className={`text-sm ${c.text}`}>
                                <b className="mr-2">{o.key}</b>
                                {o.text}
                                {right && <span className={`ml-2 text-xs font-bold ${c.correctText}`}>✓ {t('correctAnswer')}</span>}
                                {mine && !right && <span className={`ml-2 text-xs font-bold ${c.wrongText}`}>✕ {t('yourAnswer')}</span>}
                              </div>
                              {o.explanation && <p className={`mt-1 text-xs leading-relaxed ${c.sub}`}>{o.explanation}</p>}
                            </div>
                          );
                        })}
                        {q.explanation && (
                          <p className={`pt-1 text-sm leading-relaxed ${c.text}`}>
                            <b className={c.primaryText}>{t('explanationTitle')}: </b>
                            {q.explanation}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
