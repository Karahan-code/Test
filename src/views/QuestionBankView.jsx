import { useMemo, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, ConfirmModal, Modal, TopControls } from '../components/ui';
import { NavButtons } from '../components/NavButtons';
import { RichQuestionText } from '../components/RichQuestionText';
import {
  IconAlertCircle,
  IconBulb,
  IconCards,
  IconCheck,
  IconChevron,
  IconClock,
  IconFolder,
  IconNote,
  IconPlay,
  IconStar,
  IconStarFilled,
} from '../components/Icons';
import { playClick, playComplete, playStep } from '../sound';
import {
  DEFAULT_FOLDER_COLOR,
  formatStemForDisplay,
  getDescendantFolderIds,
  getFolderAncestors,
  isQuestionValid,
} from '../utils';

/**
 * Shared smart bank view for both:
 *  - kind === 'starred'  ("Favori Sorular" / "Starred")
 *  - kind === 'mistakes' ("Hata Defteri" / "Mistake Bank")
 */
export function QuestionBankView({ kind, nav, onStartPractice, onStartFlashcards }) {
  const { db, c, t, themeName, actions, toast } = useApp();
  const isStarredView = kind === 'starred';
  const isDark = themeName === 'dark';

  const [folderFilter, setFolderFilter] = useState('all'); // 'all' | 'unfiled' | folderId
  const [expanded, setExpanded] = useState({});
  const [practiceModal, setPracticeModal] = useState(false);
  const [practiceMode, setPracticeMode] = useState('study');
  const [practiceMinutes, setPracticeMinutes] = useState(20);
  const [confirmBulkMaster, setConfirmBulkMaster] = useState(false);

  const folderOptions = useMemo(() => {
    return db.folders
      .map((f) => ({
        id: f.id,
        path: getFolderAncestors(db.folders, f.id)
          .map((a) => a.name)
          .join(' › '),
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }, [db.folders]);

  const allEntries = useMemo(() => {
    const stats = db.questionStats || {};
    const list = [];
    for (const tst of db.tests) {
      const ancestors = tst.folderId ? getFolderAncestors(db.folders, tst.folderId) : [];
      const rootFolder = ancestors[0] || null;
      const folderPath = ancestors.map((a) => a.name).join(' › ');
      const folderColor = rootFolder?.color || ancestors[ancestors.length - 1]?.color || DEFAULT_FOLDER_COLOR;

      for (const q of tst.questions || []) {
        const st = stats[q.id];
        if (isStarredView) {
          if (!q.starred) continue;
        } else {
          if (!st || !(st.wrongCount > 0) || st.mastered) continue;
        }
        list.push({
          question: q,
          test: tst,
          folderId: tst.folderId || null,
          folderPath,
          folderColor,
          wrongCount: st?.wrongCount || 0,
          lastWrongAt: st?.lastWrongAt || null,
        });
      }
    }

    if (!isStarredView) {
      list.sort((a, b) => b.wrongCount - a.wrongCount || String(b.lastWrongAt || '').localeCompare(String(a.lastWrongAt || '')));
    }
    return list;
  }, [db.tests, db.folders, db.questionStats, isStarredView]);

  const filtered = useMemo(() => {
    if (folderFilter === 'all') return allEntries;
    if (folderFilter === 'unfiled') return allEntries.filter((e) => !e.folderId);
    const desc = getDescendantFolderIds(db.folders, folderFilter);
    return allEntries.filter((e) => e.folderId && desc.has(e.folderId));
  }, [allEntries, folderFilter, db.folders]);

  const validForPractice = useMemo(
    () =>
      filtered
        .filter((e) => isQuestionValid(e.question))
        .map((e) => ({
          ...e.question,
          sourceTestId: e.test.id,
          sourceQuestionId: e.question.id,
          sourceTestName: e.test.name,
        })),
    [filtered]
  );

  const openPracticeModal = () => {
    if (!validForPractice.length) {
      toast(t('needAtLeast'));
      return;
    }
    setPracticeMode('study');
    setPracticeMinutes(Math.max(1, validForPractice.length));
    setPracticeModal(true);
  };

  const launchFlashcards = () => {
    if (!validForPractice.length) {
      toast(t('needAtLeast'));
      return;
    }
    onStartFlashcards?.({
      testId: null,
      testName: isStarredView ? t('starred') : t('mistakeBank'),
      questions: validForPractice,
      kind,
    });
  };

  const handleBulkMaster = () => {
    const qIds = filtered.map((e) => e.question.id);
    if (!qIds.length) return;
    const stats = db.questionStats || {};
    const snapshot = {};
    for (const id of qIds) {
      if (stats[id]) snapshot[id] = { ...stats[id] };
    }
    actions.markQuestionsMastered(qIds);
    playComplete();
    toast(t('markedAllMasteredToast', { n: qIds.length }), {
      duration: 6000,
      actionLabel: t('undo'),
      onAction: () => {
        actions.restoreQuestionStats(snapshot);
        playStep();
        toast(t('undoneToast'));
      },
    });
  };

  const isFiltered = folderFilter !== 'all';

  return (
    <div className="flex h-full flex-col">
      <header className="space-y-3 px-8 pb-4 pt-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <NavButtons nav={nav} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5">
                <span
                  style={{ color: isStarredView ? '#F59E0B' : isDark ? '#EA4335' : '#D93025' }}
                  className="flex flex-none"
                >
                  {isStarredView ? <IconStarFilled size={22} /> : <IconAlertCircle size={22} />}
                </span>
                <h1 className={`truncate text-2xl font-bold tracking-tight ${c.text}`}>
                  {isStarredView ? t('starred') : t('mistakeBank')}
                </h1>
              </div>
              <p className={`mt-0.5 text-sm ${c.sub}`}>
                {filtered.length === 1 ? t('questionsCount1') : t('questionsCount', { n: filtered.length })}
              </p>
            </div>
          </div>
          <TopControls />
        </div>

        {/* Filter by Folder + Bulk Master + Flashcards + Practice CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <label className={`text-xs font-medium ${c.sub}`}>{t('filterByFolder')}:</label>
            <select
              value={folderFilter}
              onChange={(e) => {
                playClick();
                setFolderFilter(e.target.value);
              }}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium outline-none ${c.input}`}
            >
              <option value="all">{t('allFolders')}</option>
              <option value="unfiled">{t('unfiled')}</option>
              {folderOptions.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isStarredView && filtered.length > 0 && (
              <Btn
                kind="outline"
                className="!px-3.5 !py-1.5 text-xs"
                onClick={() => setConfirmBulkMaster(true)}
              >
                <IconCheck size={14} className={c.correctText} />
                {isFiltered
                  ? t('markFilteredMastered', { n: filtered.length })
                  : t('markAllMastered')}
              </Btn>
            )}
            <Btn
              kind="outline"
              className="!px-3.5 !py-1.5 text-xs"
              disabled={validForPractice.length === 0}
              onClick={launchFlashcards}
            >
              <IconCards size={14} /> {t('reviewAsFlashcards')}
            </Btn>
            <Btn onClick={openPracticeModal} disabled={validForPractice.length === 0}>
              <IconPlay size={13} /> {t('practiceTheseQuestions')} ({validForPractice.length})
            </Btn>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-8 pb-10">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <div className={`mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${c.cardAlt} ${c.sub}`}>
              {isStarredView ? <IconStar size={30} /> : <IconAlertCircle size={30} />}
            </div>
            <h3 className={`text-lg font-semibold ${c.text}`}>
              {isStarredView ? t('starredEmptyTitle') : t('mistakesEmptyTitle')}
            </h3>
            <p className={`mt-1 max-w-md text-sm ${c.sub}`}>
              {isStarredView ? t('starredEmptyDesc') : t('mistakesEmptyDesc')}
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-3">
            {filtered.map((entry) => {
              const { question: q, test, folderPath, folderColor, wrongCount } = entry;
              const isOpen = !!expanded[q.id];
              return (
                <div key={`${test.id}-${q.id}`} className={`rounded-2xl border transition-colors ${c.card} ${c.border}`}>
                  <div className="flex items-start gap-3 p-4">
                    <button
                      type="button"
                      onClick={() => {
                        playClick();
                        setExpanded((prev) => ({ ...prev, [q.id]: !prev[q.id] }));
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${c.border} ${c.bg} ${c.sub}`}>
                          {test.name}
                        </span>
                        {folderPath && (
                          <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${c.sub}`}>
                            <span style={{ color: folderColor }} className="inline-flex">
                              <IconFolder size={12} />
                            </span>
                            {folderPath}
                          </span>
                        )}
                        {!isStarredView && wrongCount > 0 && (
                          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${c.wrongBox} ${c.wrongText}`}>
                            {t('wrongCountBadge', { n: wrongCount })}
                          </span>
                        )}
                      </div>
                      <p className={`whitespace-pre-line text-sm font-semibold leading-relaxed ${c.text}`}>
                        <RichQuestionText text={formatStemForDisplay(q.text)} />
                      </p>
                      {q.userNote && (
                        <div className={`mt-2 inline-flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${c.warnBox}`}>
                          <IconNote size={13} className="mt-0.5 flex-none" />
                          <span className="whitespace-pre-line">{q.userNote}</span>
                        </div>
                      )}
                    </button>

                    <div className="flex flex-none items-center gap-1.5">
                      {!isStarredView && (
                        <button
                          type="button"
                          onClick={() => {
                            playStep();
                            actions.markQuestionMastered(q.id, true);
                            toast(t('markedMastered'));
                          }}
                          title={t('markMastered')}
                          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${c.badgeFree}`}
                        >
                          <IconCheck size={13} />
                          <span className="hidden sm:inline">{t('markMastered')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          playStep();
                          actions.toggleStar(test.id, q.id);
                          toast(q.starred ? t('starredRemoved') : t('starredAdded'));
                        }}
                        title={q.starred ? t('unstarQuestion') : t('starQuestion')}
                        className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors ${
                          q.starred
                            ? isDark
                              ? 'border-[#F59E0B] bg-[#2A2310] text-[#F59E0B]'
                              : 'border-[#F59E0B] bg-[#FEF7E0] text-[#D97706]'
                            : c.outlineBtn
                        }`}
                      >
                        {q.starred ? <IconStarFilled size={14} /> : <IconStar size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playClick();
                          setExpanded((prev) => ({ ...prev, [q.id]: !prev[q.id] }));
                        }}
                        className={`rounded-full p-1.5 ${c.ghostBtn}`}
                      >
                        <IconChevron size={15} className={`transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className={`space-y-2 border-t px-4 py-3.5 ${c.border}`}>
                      {q.questionImage && (
                        <img
                          src={q.questionImage}
                          alt=""
                          className={`mb-2 max-h-44 rounded-xl border object-contain ${c.border}`}
                        />
                      )}
                      {q.options.map((o, oi) => {
                        const isRight = o.key === q.correct;
                        return (
                          <div
                            key={o.key}
                            className={`rounded-xl border px-3.5 py-2 text-sm ${
                              isRight ? c.correctBox : `${c.bg} ${c.border}`
                            }`}
                          >
                            <div className={c.text}>
                              <b className="mr-2">{o.key})</b>
                              <RichQuestionText text={o.text} />
                              {isRight && <span className={`ml-2 text-xs font-bold ${c.correctText}`}>✓ {t('correctAnswer')}</span>}
                            </div>
                            {q.optionImages?.[oi] && (
                              <img src={q.optionImages[oi]} alt={o.key} className="mt-1.5 max-h-20 rounded-lg object-contain" />
                            )}
                            {o.explanation && <p className={`mt-1 text-xs leading-relaxed ${c.sub}`}>{o.explanation}</p>}
                          </div>
                        );
                      })}
                      {q.explanation && (
                        <p className={`pt-1 text-xs leading-relaxed ${c.text}`}>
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
        )}
      </div>

      {/* Confirmation Modal for Mark All / Mark Filtered as Mastered */}
      {confirmBulkMaster && (
        <ConfirmModal
          title={isFiltered ? t('markFilteredMastered', { n: filtered.length }) : t('markAllMastered')}
          message={t('markAllMasteredConfirm', { n: filtered.length })}
          confirmLabel={t('markMastered')}
          danger={false}
          onClose={() => setConfirmBulkMaster(false)}
          onConfirm={handleBulkMaster}
        />
      )}

      {/* Practice Mode Selector Modal */}
      {practiceModal && (
        <Modal
          title={`${t('practiceTheseQuestions')} · ${isStarredView ? t('starred') : t('mistakeBank')}`}
          width="max-w-lg"
          onClose={() => setPracticeModal(false)}
          footer={
            <>
              <Btn kind="outline" onClick={() => setPracticeModal(false)}>
                {t('cancel')}
              </Btn>
              <Btn
                onClick={() => {
                  const limitSec = practiceMode === 'exam' ? Math.max(0, Number(practiceMinutes) || 0) * 60 : 0;
                  setPracticeModal(false);
                  onStartPractice({
                    testId: null,
                    testName: isStarredView ? t('starred') : t('mistakeBank'),
                    questions: validForPractice,
                    mode: practiceMode,
                    limitSec,
                    kind,
                  });
                }}
              >
                {t('beginTest')}
              </Btn>
            </>
          }
        >
          <p className={`mb-3 text-sm ${c.sub}`}>{t('chooseMode')}</p>
          <div className="space-y-3">
            {[
              { id: 'study', title: t('studyMode'), desc: t('studyDesc'), icon: <IconBulb size={20} /> },
              { id: 'exam', title: t('examMode'), desc: t('examDesc'), icon: <IconClock size={20} /> },
            ].map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => {
                  playClick();
                  setPracticeMode(o.id);
                }}
                className={`flex w-full items-start gap-3 rounded-2xl border-2 p-4 text-left ${
                  practiceMode === o.id ? c.selectedBox : `${c.border} ${c.bg}`
                }`}
              >
                <span className={`mt-0.5 ${practiceMode === o.id ? c.primaryText : c.sub}`}>{o.icon}</span>
                <span>
                  <span className={`block font-semibold ${c.text}`}>{o.title}</span>
                  <span className={`block text-sm ${c.sub}`}>{o.desc}</span>
                </span>
              </button>
            ))}
          </div>
          {practiceMode === 'exam' && (
            <div className="mt-4">
              <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('timeLimit')}</label>
              <input
                type="number"
                min="0"
                value={practiceMinutes}
                onChange={(e) => setPracticeMinutes(e.target.value)}
                className={`w-32 rounded-xl border px-3.5 py-2 text-sm outline-none ${c.input}`}
              />
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
