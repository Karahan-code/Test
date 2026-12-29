import { useMemo, useState } from 'react';
import { useApp } from '../i18n';
import {
  ALL_LETTERS,
  computeCourseResult,
  getLetterColors,
} from '../grades';
import { DEFAULT_FOLDER_COLOR, fmt2, hexToRgba, uid } from '../utils';
import { playClick } from '../sound';
import {
  IconCalculator,
  IconChevronDown,
  IconGraduationCap,
  IconPlus,
  IconTrash,
} from './Icons';

/**
 * Collapsible In-Folder Course Grade Calculator Card.
 * Rendered ONLY at the top of root course folders on Dashboard (hidden in subfolders & Unfiled).
 * Bidirectionally synced with `db.courses` (auto-creates a linked course record on first edit).
 */
export function GradeCalculatorCard({ folder, onOpenCourses }) {
  const { db, c, t, themeName, settings, actions } = useApp();
  const isDark = themeName === 'dark';
  const [expanded, setExpanded] = useState(false);

  const course = useMemo(
    () => (db.courses || []).find((x) => x.linkedFolderId === folder?.id) || null,
    [db.courses, folder?.id]
  );

  const defaultMw = settings.defaultMidtermWeight ?? 30;
  const defaultFw = settings.defaultFinalWeight ?? 70;
  const gradeScale = settings.gradeScale;

  const workingCourse = useMemo(
    () =>
      course || {
        id: null,
        name: folder?.name || '',
        credits: 5,
        termIndex: 1,
        termLabel: '1. Dönem — Güz',
        status: 'active',
        midterm: null,
        final: null,
        resit: null,
        summerSchool: null,
        summerSchoolFull: false,
        midtermWeight: defaultMw,
        finalWeight: defaultFw,
        extraComponents: [],
        manualLetterGrade: '',
        linkedFolderId: folder?.id || null,
      },
    [course, folder, defaultMw, defaultFw]
  );

  const res = useMemo(
    () => computeCourseResult(workingCourse, gradeScale, defaultMw, defaultFw),
    [workingCourse, gradeScale, defaultMw, defaultFw]
  );

  const patchCourse = (patch) => {
    if (course) {
      actions.updateCourse(course.id, patch);
    } else if (folder) {
      actions.addCourse({
        name: folder.name,
        code: '',
        credits: 5,
        termIndex: 1,
        termLabel: '1. Dönem — Güz',
        status: 'active',
        color: folder.color || DEFAULT_FOLDER_COLOR,
        icon: folder.icon || 'book-open',
        linkedFolderId: folder.id,
        midtermWeight: defaultMw,
        finalWeight: defaultFw,
        ...patch,
      });
    }
  };

  const addExtraComponent = () => {
    playClick();
    const list = [...(workingCourse.extraComponents || []), { id: uid(), label: t('gradeExtraDefaultLabel'), weight: 10, score: null }];
    // Auto-reduce finalWeight by 10 if sum was 100 so weights remain valid conveniently
    const nextFw = res.weightValid && workingCourse.finalWeight >= 10 ? workingCourse.finalWeight - 10 : workingCourse.finalWeight;
    patchCourse({ extraComponents: list, finalWeight: nextFw });
  };

  const updateExtra = (id, patch) => {
    const list = (workingCourse.extraComponents || []).map((ex) => (ex.id === id ? { ...ex, ...patch } : ex));
    patchCourse({ extraComponents: list });
  };

  const removeExtra = (id) => {
    playClick();
    const removed = (workingCourse.extraComponents || []).find((ex) => ex.id === id);
    const list = (workingCourse.extraComponents || []).filter((ex) => ex.id !== id);
    const nextFw = removed && res.weightValid ? Math.min(100, (workingCourse.finalWeight || 0) + (Number(removed.weight) || 0)) : workingCourse.finalWeight;
    patchCourse({ extraComponents: list, finalWeight: nextFw });
  };

  const parseNumInput = (raw) => {
    if (raw === '' || raw === null || raw === undefined) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
  };

  const folderAccent = folder?.color || DEFAULT_FOLDER_COLOR;
  const letterCol = getLetterColors(res.letter, isDark);
  const inputCls = `w-full rounded-xl border px-3 py-1.5 text-sm outline-none ${c.input}`;

  return (
    <div
      style={{
        borderColor: expanded ? hexToRgba(folderAccent, 0.5) : undefined,
      }}
      className={`mb-5 overflow-hidden rounded-2xl border transition-colors ${c.card} ${expanded ? '' : c.border}`}
    >
      {/* Collapsible Header Summary Bar */}
      <button
        type="button"
        onClick={() => {
          playClick();
          setExpanded((v) => !v);
        }}
        className={`flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left transition-colors ${c.cardHover}`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            style={{
              backgroundColor: hexToRgba(folderAccent, isDark ? 0.18 : 0.12),
              color: folderAccent,
            }}
            className="flex h-8 w-8 flex-none items-center justify-center rounded-xl"
          >
            <IconCalculator size={16} />
          </span>
          <div className="min-w-0">
            <div className={`text-xs font-semibold uppercase tracking-wide ${c.sub}`}>
              {t('gradeCalcTitle')}
            </div>
            <div className={`mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs ${c.text}`}>
              {res.midterm !== null || res.effectiveFinal !== null || res.letter ? (
                <>
                  <span>
                    {t('gradeMidterm')}: <strong>{res.midterm !== null ? res.midterm : '—'}</strong>
                  </span>
                  <span className={c.sub}>·</span>
                  <span>
                    {res.finalSource === 'summer'
                      ? t('gradeSummer')
                      : res.finalSource === 'resit'
                        ? t('gradeResit')
                        : t('gradeFinal')}
                    : <strong>{res.effectiveFinal !== null ? res.effectiveFinal : '—'}</strong>
                  </span>
                  {res.numericScore !== null && (
                    <>
                      <span className={c.sub}>·</span>
                      <span>
                        {t('gradeSuccessScore')}: <strong>{fmt2(res.numericScore)}</strong>
                      </span>
                    </>
                  )}
                </>
              ) : (
                <span className={c.sub}>{t('gradeCalcEmptyHint')}</span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {res.letter && (
            <span
              style={{
                backgroundColor: letterCol.bg,
                borderColor: letterCol.border,
                color: letterCol.text,
              }}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold"
            >
              {res.letter}
              {res.points !== null ? ` · ${res.points.toFixed(1)}` : ''}
              {res.isOverride ? ' *' : ''}
            </span>
          )}
          <IconChevronDown
            size={16}
            className={`${c.sub} transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {/* Smooth Expanded Body */}
      <div
        style={{ gridTemplateRows: expanded ? '1fr' : '0fr' }}
        className="grid transition-[grid-template-rows] duration-200 ease-out"
      >
        <div className="overflow-hidden">
          <div className={`border-t px-4 py-4 space-y-4 ${c.border}`}>
            {/* Primary Scores + Weights Grid */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className={`text-xs font-medium ${c.sub}`}>{t('gradeMidterm')}</label>
                  <div className="flex items-center gap-1 text-[11px]">
                    <span className={c.sub}>%</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={workingCourse.midtermWeight}
                      onChange={(e) => patchCourse({ midtermWeight: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                      className={`w-12 rounded-md border px-1.5 py-0.5 text-center text-[11px] outline-none ${c.input}`}
                    />
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  placeholder="0–100"
                  value={workingCourse.midterm ?? ''}
                  onChange={(e) => patchCourse({ midterm: parseNumInput(e.target.value) })}
                  className={inputCls}
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className={`text-xs font-medium ${c.sub}`}>{t('gradeFinal')}</label>
                  <div className="flex items-center gap-1 text-[11px]">
                    <span className={c.sub}>%</span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={workingCourse.finalWeight}
                      onChange={(e) => patchCourse({ finalWeight: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                      className={`w-12 rounded-md border px-1.5 py-0.5 text-center text-[11px] outline-none ${c.input}`}
                    />
                  </div>
                </div>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  placeholder="0–100"
                  value={workingCourse.final ?? ''}
                  onChange={(e) => patchCourse({ final: parseNumInput(e.target.value) })}
                  className={inputCls}
                />
              </div>

              <div>
                <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('gradeResitOpt')}</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  placeholder="—"
                  value={workingCourse.resit ?? ''}
                  onChange={(e) => patchCourse({ resit: parseNumInput(e.target.value) })}
                  className={inputCls}
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-1">
                  <label className={`text-xs font-medium ${c.sub}`}>{t('gradeSummerOpt')}</label>
                  <label className={`flex cursor-pointer items-center gap-1 text-[10px] ${c.sub}`} title={t('gradeSummerFullHint')}>
                    <input
                      type="checkbox"
                      checked={!!workingCourse.summerSchoolFull}
                      onChange={(e) => patchCourse({ summerSchoolFull: e.target.checked })}
                      className="accent-[#4285F4]"
                    />
                    100%
                  </label>
                </div>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  placeholder="—"
                  value={workingCourse.summerSchool ?? ''}
                  onChange={(e) => patchCourse({ summerSchool: parseNumInput(e.target.value) })}
                  className={inputCls}
                />
              </div>
            </div>

            {/* Extra Components (Homework / Quiz / Project) */}
            {(workingCourse.extraComponents || []).length > 0 && (
              <div className="space-y-2">
                {workingCourse.extraComponents.map((ex) => (
                  <div key={ex.id} className="grid grid-cols-[1fr_76px_96px_32px] items-center gap-2">
                    <input
                      value={ex.label}
                      onChange={(e) => updateExtra(ex.id, { label: e.target.value })}
                      placeholder={t('gradeExtraDefaultLabel')}
                      className={inputCls}
                    />
                    <div className="flex items-center gap-1">
                      <span className={`text-xs ${c.sub}`}>%</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={ex.weight}
                        onChange={(e) => updateExtra(ex.id, { weight: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                        className={inputCls}
                      />
                    </div>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      placeholder="0–100"
                      value={ex.score ?? ''}
                      onChange={(e) => updateExtra(ex.id, { score: parseNumInput(e.target.value) })}
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => removeExtra(ex.id)}
                      className={`flex h-8 w-8 items-center justify-center rounded-lg ${c.ghostBtn} ${c.dangerText}`}
                      title={t('delete')}
                    >
                      <IconTrash size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Weight sum + Add extra + Manual Letter Override */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addExtraComponent}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium ${c.outlineBtn}`}
                >
                  <IconPlus size={12} /> {t('gradeAddExtra')}
                </button>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    res.weightValid
                      ? isDark
                        ? 'border-[#1F4D2E] bg-[#132218] text-[#34A853]'
                        : 'border-[#B7DFC4] bg-[#E6F4EA] text-[#1E8E3E]'
                      : isDark
                        ? 'border-[#5B2326] bg-[#261517] text-[#EA4335]'
                        : 'border-[#F5C2BE] bg-[#FCE8E6] text-[#D93025]'
                  }`}
                >
                  {t('gradeWeightSum', { n: res.weightSum })}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className={`flex cursor-pointer items-center gap-1.5 text-xs ${c.sub}`}>
                  <input
                    type="checkbox"
                    checked={!!workingCourse.manualLetterGrade}
                    onChange={(e) =>
                      patchCourse({ manualLetterGrade: e.target.checked ? res.letter || 'CC' : '' })
                    }
                    className="accent-[#4285F4]"
                  />
                  {t('gradeManualLetter')}
                </label>
                {workingCourse.manualLetterGrade && (
                  <select
                    value={workingCourse.manualLetterGrade}
                    onChange={(e) => patchCourse({ manualLetterGrade: e.target.value })}
                    className={`rounded-lg border px-2 py-1 text-xs font-semibold outline-none ${c.input}`}
                  >
                    {ALL_LETTERS.map((L) => (
                      <option key={L} value={L}>
                        {L}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {/* Live "What do I need on Final?" helper when only Midterm is entered */}
            {res.neededTargets.length > 0 && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 ${
                  isDark ? 'border-[#243B5E] bg-[#14233B]' : 'border-[#AECBFA] bg-[#E8F0FE]'
                }`}
              >
                <div className={`mb-1.5 text-xs font-semibold ${isDark ? 'text-[#8AB4F8]' : 'text-[#1A73E8]'}`}>
                  {t('gradeNeededFinalTitle')}
                </div>
                <div className="flex flex-wrap gap-2">
                  {res.neededTargets.map((tg) => (
                    <span
                      key={tg.letter}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${c.card} ${c.border}`}
                    >
                      <strong className={c.text}>{tg.letter}</strong> ({tg.minScore}+):{' '}
                      {tg.alreadyMet ? (
                        <span className={c.correctText}>{t('gradeTargetMet')}</span>
                      ) : tg.impossible ? (
                        <span className={c.dangerText}>{t('gradeTargetImpossible')}</span>
                      ) : (
                        <strong className={c.primaryText}>{tg.needed}</strong>
                      )}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Footer Result + Link to Courses Page */}
            <div className={`flex flex-wrap items-center justify-between gap-2 border-t pt-3 ${c.border}`}>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span>
                  {t('gradeSuccessScore')}:{' '}
                  <strong className={`text-sm ${c.text}`}>
                    {res.numericScore !== null ? fmt2(res.numericScore) : '—'}
                  </strong>
                </span>
                {res.letter && (
                  <span
                    style={{
                      backgroundColor: letterCol.bg,
                      borderColor: letterCol.border,
                      color: letterCol.text,
                    }}
                    className="rounded-full border px-2.5 py-0.5 font-bold"
                  >
                    {res.letter} ({res.points?.toFixed(2)})
                  </span>
                )}
                {res.isOverride && <span className={`text-[11px] ${c.sub}`}>({t('gradeBellCurveOverride')})</span>}
              </div>
              {onOpenCourses && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onOpenCourses();
                  }}
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold ${c.primaryText} hover:underline`}
                >
                  <IconGraduationCap size={14} /> {t('gradeOpenCourses')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
