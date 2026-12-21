import { useMemo, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconBulb, IconCheck, IconClock, IconFile, IconShuffle } from './Icons';
import { FolderIcon } from './FolderIcons';
import { playClick } from '../sound';
import { EXAM_PRESETS, getExamPreset } from '../presets';
import {
  DEFAULT_FOLDER_COLOR,
  getDescendantFolderIds,
  getFolderIconColor,
  isQuestionValid,
  shuffleArray,
  shuffleQuestionOptions,
} from '../utils';

/**
 * Mix Exam Builder ("Karma Deneme Oluşturucu"):
 * Select any combination of folders (recursively including nested subfolders) and individual tests,
 * customize question count, question/option shuffling (with exact answer & explanation remapping),
 * mistake prioritization, and Study vs Exam mode.
 */
export function MixExamModal({ initialFolderId = null, initialTestIds = null, onStart, onClose }) {
  const { db, c, t, lang, settings, actions, toast } = useApp();

  // Compute initial selected test IDs based on explicit selection or folder scope
  const initialSelected = useMemo(() => {
    if (Array.isArray(initialTestIds) && initialTestIds.length > 0) {
      return new Set(initialTestIds);
    }
    if (initialFolderId) {
      const desc = getDescendantFolderIds(db.folders, initialFolderId);
      return new Set(db.tests.filter((x) => x.folderId && desc.has(x.folderId)).map((x) => x.id));
    }
    return new Set(db.tests.map((x) => x.id));
  }, [db.folders, db.tests, initialFolderId, initialTestIds]);

  const initPreset = getExamPreset(settings.examPreset || 'custom');
  const [selectedTestIds, setSelectedTestIds] = useState(initialSelected);
  const [presetId, setPresetId] = useState(initPreset.id);
  const [countMode, setCountMode] = useState(initPreset.questions ? 'custom' : '20');
  const [customCount, setCustomCount] = useState(initPreset.questions || 25);
  const [shuffleQs, setShuffleQs] = useState(true);
  const [shuffleOpts, setShuffleOpts] = useState(true);
  const [prioritizeMistakes, setPrioritizeMistakes] = useState(false);
  const [mode, setMode] = useState('study');
  const [minutes, setMinutes] = useState(initPreset.minutes || 20);

  const applyPreset = (id) => {
    playClick();
    setPresetId(id);
    const p = getExamPreset(id);
    if (p.questions) {
      setCountMode('custom');
      setCustomCount(p.questions);
    }
    if (p.minutes) setMinutes(p.minutes);
  };

  const makeDefaultPreset = () => {
    const p = getExamPreset(presetId);
    const patch = { examPreset: p.id };
    if (p.maxScore) patch.maxScore = p.maxScore;
    if (p.penaltyRule !== null) patch.penaltyRule = p.penaltyRule;
    actions.setSettings(patch);
    toast(t('presetSavedDefault', { name: lang === 'tr' ? p.nameTr : p.nameEn }));
  };

  // Build flat DFS folder tree for clean checklist display
  const treeRows = useMemo(() => {
    const rows = [];
    const walk = (parentId, depth) => {
      const kids = db.folders
        .filter((f) => (f.parentId || null) === parentId)
        .sort((a, b) => a.name.localeCompare(b.name));
      for (const f of kids) {
        const desc = getDescendantFolderIds(db.folders, f.id);
        const subTests = db.tests.filter((x) => x.folderId && desc.has(x.folderId));
        const directTests = db.tests
          .filter((x) => x.folderId === f.id)
          .sort((a, b) => a.name.localeCompare(b.name));
        rows.push({ type: 'folder', folder: f, depth, subTestIds: subTests.map((x) => x.id) });
        for (const tst of directTests) {
          rows.push({ type: 'test', test: tst, depth: depth + 1 });
        }
        walk(f.id, depth + 1);
      }
    };
    walk(null, 0);
    const unfiled = db.tests.filter((x) => !x.folderId).sort((a, b) => a.name.localeCompare(b.name));
    if (unfiled.length) {
      rows.push({ type: 'unfiled', depth: 0, subTestIds: unfiled.map((x) => x.id) });
      for (const tst of unfiled) {
        rows.push({ type: 'test', test: tst, depth: 1 });
      }
    }
    return rows;
  }, [db.folders, db.tests]);

  const pool = useMemo(() => {
    const list = [];
    for (const tst of db.tests) {
      if (!selectedTestIds.has(tst.id)) continue;
      for (const q of tst.questions || []) {
        if (!isQuestionValid(q)) continue;
        list.push({
          ...q,
          sourceTestId: tst.id,
          sourceQuestionId: q.id,
          sourceTestName: tst.name,
          sourceFolderId: tst.folderId || null,
        });
      }
    }
    return list;
  }, [db.tests, selectedTestIds]);

  const available = pool.length;
  const desiredCount =
    countMode === 'all'
      ? available
      : countMode === 'custom'
        ? Math.max(1, Math.min(available || 1, Number(customCount) || 1))
        : Math.min(available, Number(countMode));

  const toggleTest = (id) => {
    playClick();
    setSelectedTestIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (ids) => {
    if (!ids.length) return;
    playClick();
    setSelectedTestIds((prev) => {
      const next = new Set(prev);
      const allSelected = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const handleStart = () => {
    if (!available) return;
    const stats = db.questionStats || {};
    let ordered;

    if (prioritizeMistakes) {
      const mistakes = pool.filter((q) => stats[q.sourceQuestionId]?.wrongCount > 0 && !stats[q.sourceQuestionId]?.mastered);
      const others = pool.filter((q) => !(stats[q.sourceQuestionId]?.wrongCount > 0 && !stats[q.sourceQuestionId]?.mastered));
      const mOrdered = shuffleQs ? shuffleArray(mistakes) : mistakes;
      const oOrdered = shuffleQs ? shuffleArray(others) : others;
      ordered = [...mOrdered, ...oOrdered];
    } else {
      ordered = shuffleQs ? shuffleArray(pool) : [...pool];
    }

    let picked = ordered.slice(0, Math.min(desiredCount, ordered.length));
    if (shuffleOpts) {
      picked = picked.map((q) => shuffleQuestionOptions(q));
    }

    const folderObj = initialFolderId ? db.folders.find((f) => f.id === initialFolderId) : null;
    const title = folderObj ? `${t('mixExam')} · ${folderObj.name}` : t('mixExam');
    const folderIds = [...new Set(picked.map((q) => q.sourceFolderId).filter(Boolean))];
    const activePreset = getExamPreset(presetId);
    const scoringOverride =
      activePreset.id !== 'custom' && activePreset.maxScore
        ? { maxScore: activePreset.maxScore, penaltyRule: activePreset.penaltyRule }
        : null;

    onStart({
      testId: null,
      testName: title,
      folderIds,
      questions: picked,
      mode,
      limitSec: mode === 'exam' ? Math.max(0, Number(minutes) || 0) * 60 : 0,
      scoringOverride,
      kind: 'mix',
    });
    onClose();
  };

  const pills = [
    { id: '10', label: '10' },
    { id: '20', label: '20' },
    { id: '40', label: '40' },
    { id: '60', label: '60' },
    { id: 'all', label: `${t('allCount')} (${available})` },
  ];

  return (
    <Modal
      title={t('mixExamBuilder')}
      width="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn onClick={handleStart} disabled={available === 0}>
            <IconShuffle size={15} /> {t('startMixExam')} ({available ? desiredCount : 0})
          </Btn>
        </>
      }
    >
      <div className="space-y-5">
        {/* Source Folder / Test Checklist */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className={`text-xs font-semibold uppercase tracking-wider ${c.sub}`}>{t('selectSources')}</span>
            <div className="flex items-center gap-3 text-xs">
              <span className={`font-semibold ${c.primaryText}`}>
                {t('availableQuestions', { n: available })}
              </span>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setSelectedTestIds(new Set(db.tests.map((x) => x.id)));
                }}
                className={`hover:underline ${c.sub}`}
              >
                {t('selectAll')}
              </button>
              <button
                type="button"
                onClick={() => {
                  playClick();
                  setSelectedTestIds(new Set());
                }}
                className={`hover:underline ${c.sub}`}
              >
                {t('clearSelection')}
              </button>
            </div>
          </div>

          <div className={`max-h-52 space-y-1 overflow-y-auto rounded-xl border p-2.5 ${c.border} ${c.bg}`}>
            {treeRows.length === 0 ? (
              <p className={`py-6 text-center text-xs ${c.sub}`}>{t('emptyTitle')}</p>
            ) : (
              treeRows.map((row) => {
                if (row.type === 'folder' || row.type === 'unfiled') {
                  const totalIn = row.subTestIds.length;
                  const checkedCount = row.subTestIds.filter((id) => selectedTestIds.has(id)).length;
                  const allOn = totalIn > 0 && checkedCount === totalIn;
                  const someOn = checkedCount > 0 && checkedCount < totalIn;
                  const label = row.type === 'unfiled' ? t('unfiled') : row.folder.name;
                  const color = row.type === 'unfiled' ? undefined : getFolderIconColor(row.folder);

                  return (
                    <button
                      key={row.type === 'unfiled' ? '__unfiled' : row.folder.id}
                      type="button"
                      disabled={totalIn === 0}
                      onClick={() => toggleGroup(row.subTestIds)}
                      style={{ paddingLeft: `${8 + row.depth * 16}px` }}
                      className={`flex w-full items-center gap-2 rounded-lg py-1.5 pr-2 text-left text-xs font-semibold transition-colors disabled:opacity-40 ${c.cardHover} ${c.text}`}
                    >
                      <CheckBox checked={allOn} indeterminate={someOn} />
                      <span style={color ? { color } : undefined} className={color ? 'flex flex-none' : `flex flex-none ${c.sub}`}>
                        <FolderIcon icon={row.type === 'unfiled' ? 'folder' : row.folder.icon} size={15} />
                      </span>
                      <span className="min-w-0 flex-1 truncate">{label}</span>
                      <span className={`text-[11px] font-normal ${c.sub}`}>{totalIn}</span>
                    </button>
                  );
                }

                const checked = selectedTestIds.has(row.test.id);
                const validQ = (row.test.questions || []).filter(isQuestionValid).length;
                return (
                  <button
                    key={row.test.id}
                    type="button"
                    onClick={() => toggleTest(row.test.id)}
                    style={{ paddingLeft: `${8 + row.depth * 16}px` }}
                    className={`flex w-full items-center gap-2 rounded-lg py-1.5 pr-2 text-left text-xs transition-colors ${c.cardHover} ${c.text}`}
                  >
                    <CheckBox checked={checked} />
                    <IconFile size={13} className={`flex-none ${c.sub}`} />
                    <span className="min-w-0 flex-1 truncate">{row.test.name}</span>
                    <span className={`text-[11px] ${c.sub}`}>{validQ}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Exam Presets Bar */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className={`text-xs font-semibold uppercase tracking-wider ${c.sub}`}>{t('examPresetsLabel')}</label>
            {presetId !== settings.examPreset && (
              <button
                type="button"
                onClick={makeDefaultPreset}
                className={`text-xs font-medium hover:underline ${c.primaryText}`}
              >
                {t('setAsDefault')}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {EXAM_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                title={lang === 'tr' ? p.descTr : p.descEn}
                onClick={() => applyPreset(p.id)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  presetId === p.id ? c.primaryBtn : c.outlineBtn
                }`}
              >
                {lang === 'tr' ? p.nameTr : p.nameEn}
              </button>
            ))}
          </div>
        </div>

        {/* Question Count Pills + Custom Input */}
        <div>
          <label className={`mb-2 block text-xs font-semibold uppercase tracking-wider ${c.sub}`}>
            {t('questionCountLabel')}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {pills.map((p) => {
              const active = countMode === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    playClick();
                    setCountMode(p.id);
                    if (p.id !== 'all') setMinutes(Number(p.id));
                    else if (available > 0) setMinutes(available);
                  }}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active ? c.primaryBtn : c.outlineBtn
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            <input
              type="number"
              min="1"
              max={Math.max(1, available)}
              value={countMode === 'custom' ? customCount : ''}
              placeholder={t('penaltyCustom')}
              onFocus={() => setCountMode('custom')}
              onChange={(e) => {
                setCountMode('custom');
                const v = Math.max(1, Number(e.target.value) || 1);
                setCustomCount(v);
                setMinutes(v);
              }}
              className={`w-24 rounded-full border px-3 py-1.5 text-xs font-semibold outline-none ${
                countMode === 'custom' ? c.selectedBox : c.input
              }`}
            />
          </div>
        </div>

        {/* Options & Shuffling Toggles */}
        <div className="grid gap-2 sm:grid-cols-3">
          {[
            { label: t('shuffleQuestions'), on: shuffleQs, toggle: () => setShuffleQs((v) => !v) },
            { label: t('shuffleOptions'), on: shuffleOpts, toggle: () => setShuffleOpts((v) => !v) },
            { label: t('prioritizeMistakes'), on: prioritizeMistakes, toggle: () => setPrioritizeMistakes((v) => !v) },
          ].map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                playClick();
                item.toggle();
              }}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors ${
                item.on ? c.selectedBox : `${c.border} ${c.bg}`
              } ${c.text}`}
            >
              <CheckBox checked={item.on} />
              <span className="leading-snug">{item.label}</span>
            </button>
          ))}
        </div>

        {/* Study Mode vs Exam Mode */}
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { id: 'study', title: t('studyMode'), desc: t('studyDesc'), icon: <IconBulb size={18} /> },
            { id: 'exam', title: t('examMode'), desc: t('examDesc'), icon: <IconClock size={18} /> },
          ].map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => {
                playClick();
                setMode(o.id);
              }}
              className={`flex items-start gap-2.5 rounded-2xl border-2 p-3.5 text-left ${
                mode === o.id ? c.selectedBox : `${c.border} ${c.bg}`
              }`}
            >
              <span className={`mt-0.5 ${mode === o.id ? c.primaryText : c.sub}`}>{o.icon}</span>
              <span>
                <span className={`block text-sm font-semibold ${c.text}`}>{o.title}</span>
                <span className={`block text-xs ${c.sub}`}>{o.desc}</span>
              </span>
            </button>
          ))}
        </div>

        {mode === 'exam' && (
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('timeLimit')}</label>
            <input
              type="number"
              min="0"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className={`w-32 rounded-xl border px-3.5 py-2 text-sm outline-none ${c.input}`}
            />
          </div>
        )}
      </div>
    </Modal>
  );
}

function CheckBox({ checked, indeterminate = false }) {
  const { c } = useApp();
  return (
    <span
      className={`flex h-4 w-4 flex-none items-center justify-center rounded border transition-colors ${
        checked || indeterminate ? `${c.primaryBg} ${c.primaryBorder} text-[#FFFFFF]` : `${c.border} ${c.card}`
      }`}
    >
      {checked ? (
        <IconCheck size={11} />
      ) : indeterminate ? (
        <span className="h-0.5 w-2 rounded-full bg-[#FFFFFF]" />
      ) : null}
    </span>
  );
}
