import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal, TopControls } from '../components/ui';
import { NavButtons } from '../components/NavButtons';
import { FOLDER_ICONS, FolderIcon } from '../components/FolderIcons';
import {
  ALL_LETTERS,
  computeAcademicSummary,
  DEFAULT_GRADE_SCALE,
  getLetterColors,
  normalizeGradeScale,
  PROGRAM_TEMPLATES,
} from '../grades';
import { DEFAULT_FOLDER_COLOR, fmt2, FOLDER_COLORS, hexToRgba } from '../utils';
import { playClick } from '../sound';
import {
  IconCheck,
  IconFolder,
  IconGraduationCap,
  IconLink,
  IconPencil,
  IconPlus,
  IconRefresh,
  IconSliders,
  IconSparkles,
  IconTrash,
} from '../components/Icons';

/** Smooth requestAnimationFrame count-up matching StatisticsView (~650ms ease-out cubic). */
function useAnimatedNumber(target, animKey, duration = 650) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (target === null || target === undefined || Number.isNaN(Number(target))) {
      setVal(0);
      return;
    }
    const end = Number(target);
    if (end === 0) {
      setVal(0);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(end * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else setVal(end);
    };
    setVal(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, animKey, duration]);
  return val;
}

const DEFAULT_SUBFOLDERS_TR = ['Vize', 'Final', 'Yaz Okulu'];
const DEFAULT_SUBFOLDERS_EN = ['Midterm', 'Final', 'Summer School'];

const TERM_PRESETS_TR = [
  { termIndex: 1, termLabel: '1. Dönem — Güz' },
  { termIndex: 2, termLabel: '2. Dönem — Bahar' },
  { termIndex: 3, termLabel: '3. Dönem — Güz' },
  { termIndex: 4, termLabel: '4. Dönem — Bahar' },
  { termIndex: 5, termLabel: '5. Dönem — Güz' },
  { termIndex: 6, termLabel: '6. Dönem — Bahar' },
  { termIndex: 7, termLabel: '7. Dönem — Güz' },
  { termIndex: 8, termLabel: '8. Dönem — Bahar' },
];

export function CoursesView({ nav, onOpenFolder }) {
  const { db, c, t, lang, themeName, settings, actions, toast } = useApp();
  const isDark = themeName === 'dark';

  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'completed' | 'planned'
  const [termFilter, setTermFilter] = useState('all');
  const [hoveredTermIdx, setHoveredTermIdx] = useState(null);

  const [courseModal, setCourseModal] = useState(null); // null | { mode: 'add'|'edit', course?, presetTerm? }
  const [templateModal, setTemplateModal] = useState(false);
  const [scaleModal, setScaleModal] = useState(false);

  const [entered, setEntered] = useState(false);
  const dnoPathRef = useRef(null);
  const gnoPathRef = useRef(null);
  const [dnoLen, setDnoLen] = useState(0);
  const [gnoLen, setGnoLen] = useState(0);

  const defaultMw = settings.defaultMidtermWeight ?? 30;
  const defaultFw = settings.defaultFinalWeight ?? 70;
  const gradeScale = useMemo(() => normalizeGradeScale(settings.gradeScale), [settings.gradeScale]);
  const targetCredits = settings.targetCredits ?? 120;

  const summary = useMemo(
    () => computeAcademicSummary(db.courses || [], gradeScale, defaultMw, defaultFw, targetCredits),
    [db.courses, gradeScale, defaultMw, defaultFw, targetCredits]
  );

  const animKey = `${(db.courses || []).length}:${summary.gpa ?? 'n'}:${summary.completedCredits}:${statusFilter}:${termFilter}`;

  const animGpa = useAnimatedNumber(summary.gpa ?? 0, animKey);
  const animAvg100 = useAnimatedNumber(summary.avg100 ?? 0, animKey);
  const animCredits = useAnimatedNumber(summary.completedCredits, animKey);

  // Trigger fresh entry animations on mount and filter/course changes
  useEffect(() => {
    setEntered(false);
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => setEntered(true));
    });
    return () => cancelAnimationFrame(id);
  }, [animKey]);

  // SVG Term GPA + Cumulative GPA Chart geometry
  const chartW = 540;
  const chartH = 200;
  const padL = 38;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const gradedTerms = useMemo(() => summary.terms.filter((tm) => tm.termGpa !== null), [summary.terms]);

  const chartPoints = useMemo(() => {
    if (!gradedTerms.length) return [];
    const n = gradedTerms.length;
    return gradedTerms.map((tm, i) => {
      const x = n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW;
      const yDno = padT + plotH - (Math.max(0, Math.min(4, tm.termGpa || 0)) / 4) * plotH;
      const yGno = padT + plotH - (Math.max(0, Math.min(4, tm.cumulativeGpa || 0)) / 4) * plotH;
      return { x, yDno, yGno, term: tm };
    });
  }, [gradedTerms, padL, plotW, padT, plotH]);

  const dnoPath = useMemo(
    () => chartPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yDno.toFixed(1)}`).join(' '),
    [chartPoints]
  );
  const gnoPath = useMemo(
    () => chartPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.yGno.toFixed(1)}`).join(' '),
    [chartPoints]
  );

  useEffect(() => {
    if (dnoPathRef.current) {
      try {
        setDnoLen(dnoPathRef.current.getTotalLength() || 0);
      } catch {
        setDnoLen(0);
      }
    }
    if (gnoPathRef.current) {
      try {
        setGnoLen(gnoPathRef.current.getTotalLength() || 0);
      } catch {
        setGnoLen(0);
      }
    }
  }, [dnoPath, gnoPath]);

  const maxLetterCount = Math.max(1, ...summary.letterDistribution.map((x) => x.count));

  // Filtered terms for the term-grouped list
  const visibleTerms = useMemo(() => {
    return summary.terms
      .filter((tm) => termFilter === 'all' || String(tm.termIndex) === String(termFilter))
      .map((tm) => ({
        ...tm,
        courses: tm.courses.filter(({ course, result }) => {
          if (statusFilter === 'all') return true;
          if (statusFilter === 'planned') return course.status === 'planned' && !result.isGraded;
          if (statusFilter === 'completed') return result.isGraded;
          if (statusFilter === 'active') return course.status !== 'planned' && !result.isGraded;
          return true;
        }),
      }))
      .filter((tm) => tm.courses.length > 0);
  }, [summary.terms, statusFilter, termFilter]);

  const rootFolders = useMemo(
    () => (db.folders || []).filter((f) => !f.parentId && !f.isDefault),
    [db.folders]
  );
  const linkedFolderIds = useMemo(
    () => new Set((db.courses || []).map((x) => x.linkedFolderId).filter(Boolean)),
    [db.courses]
  );
  const folderMap = useMemo(() => new Map((db.folders || []).map((f) => [f.id, f])), [db.folders]);

  const creditPct = Math.min(100, Math.round((summary.completedCredits / summary.targetCredits) * 100));

  const subNames = lang === 'tr' ? DEFAULT_SUBFOLDERS_TR : DEFAULT_SUBFOLDERS_EN;

  /** Helper: ensures a root course folder + Vize/Final/Yaz Okulu subfolders exist. */
  const createCourseFolders = (name, color, icon) => {
    const col = color || DEFAULT_FOLDER_COLOR;
    const rootId = actions.addFolder(name, { parentId: null, color: col, icon: icon || 'book-open', iconColor: col });
    if (rootId) {
      for (const sn of subNames) {
        actions.addFolder(sn, { parentId: rootId, color: col, icon: 'folder', iconColor: col });
      }
    }
    return rootId;
  };

  const ensureMissingSubfolders = (rootId, color) => {
    const col = color || DEFAULT_FOLDER_COLOR;
    const existing = (db.folders || []).filter((f) => f.parentId === rootId).map((f) => f.name.toLowerCase());
    for (const sn of subNames) {
      if (!existing.includes(sn.toLowerCase())) {
        actions.addFolder(sn, { parentId: rootId, color: col, icon: 'folder', iconColor: col });
      }
    }
  };

  const handleSaveCourse = (form) => {
    let linkedFolderId = form.linkedFolderId || null;
    if (form.folderAction === 'create') {
      linkedFolderId = createCourseFolders(form.name.trim(), form.color, form.icon);
    } else if (form.folderAction === 'link' && linkedFolderId && form.createMissingSubs) {
      const f = folderMap.get(linkedFolderId);
      ensureMissingSubfolders(linkedFolderId, f?.color || form.color);
    } else if (form.folderAction === 'none') {
      linkedFolderId = null;
    }

    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      credits: Math.max(0, Number(form.credits) || 0),
      termIndex: Number(form.termIndex) || 1,
      termLabel: form.termLabel.trim() || `${form.termIndex}. Dönem`,
      status: form.status || 'active',
      color: form.color || DEFAULT_FOLDER_COLOR,
      icon: form.icon || 'book-open',
      midterm: form.midterm === '' ? null : Number(form.midterm),
      final: form.final === '' ? null : Number(form.final),
      resit: form.resit === '' ? null : Number(form.resit),
      summerSchool: form.summerSchool === '' ? null : Number(form.summerSchool),
      midtermWeight: Number(form.midtermWeight) || defaultMw,
      finalWeight: Number(form.finalWeight) || defaultFw,
      manualLetterGrade: form.manualLetterGrade || '',
      isRepeatedFromId: form.isRepeatedFromId || null,
      linkedFolderId,
    };

    if (courseModal?.mode === 'edit' && courseModal.course) {
      actions.updateCourse(courseModal.course.id, payload);
      toast(t('courseUpdated'));
    } else {
      actions.addCourse(payload);
      toast(t('courseCreated'));
    }
    setCourseModal(null);
  };

  const handleApplyTemplate = ({ rows, createFolders, targetCreds }) => {
    const valid = rows.filter((r) => r.checked && r.name.trim());
    if (!valid.length) return;
    const toInsert = valid.map((r) => {
      let linkedFolderId = null;
      if (createFolders) {
        // Reuse existing root folder with exact same name if present and unlinked
        const existing = rootFolders.find(
          (f) => f.name.toLowerCase() === r.name.trim().toLowerCase() && !linkedFolderIds.has(f.id)
        );
        if (existing) {
          linkedFolderId = existing.id;
          ensureMissingSubfolders(existing.id, existing.color || r.color);
        } else {
          linkedFolderId = createCourseFolders(r.name.trim(), r.color, r.icon);
        }
      }
      return {
        name: r.name.trim(),
        code: (r.code || '').trim(),
        credits: Math.max(0, Number(r.credits) || 0),
        termIndex: Number(r.termIndex) || 1,
        termLabel: r.termLabel || `${r.termIndex}. Dönem`,
        status: r.status || 'planned',
        color: r.color || DEFAULT_FOLDER_COLOR,
        icon: r.icon || 'book-open',
        linkedFolderId,
        midtermWeight: defaultMw,
        finalWeight: defaultFw,
      };
    });
    actions.addCoursesBatch(toInsert);
    if (targetCreds > 0 && targetCreds !== targetCredits) {
      actions.setSettings({ targetCredits: targetCreds });
    }
    toast(t('templateImported', { n: toInsert.length }));
    setTemplateModal(false);
  };

  const gridStroke = isDark ? '#2D2F33' : '#DADCE0';
  const axisText = isDark ? '#9AA0A6' : '#5F6368';
  const blueCol = isDark ? '#4285F4' : '#1A73E8';
  const greenCol = isDark ? '#34A853' : '#1E8E3E';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header */}
      <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4 ${c.border}`}>
        <div className="flex items-center gap-3">
          {nav && <NavButtons nav={nav} />}
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                isDark ? 'bg-[#14233B] text-[#60A5FA]' : 'bg-[#E8F0FE] text-[#1A73E8]'
              }`}
            >
              <IconGraduationCap size={19} />
            </span>
            <div>
              <h1 className={`text-xl font-bold ${c.text}`}>{t('coursesTitle')}</h1>
              <p className={`text-xs ${c.sub}`}>{t('coursesSubtitle')}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Btn
            kind="outline"
            onClick={() => {
              playClick();
              setScaleModal(true);
            }}
            className="!px-3 !py-1.5 !text-xs"
          >
            <IconSliders size={14} /> {t('gradeScaleBtn')}
          </Btn>
          <Btn
            kind="outline"
            onClick={() => {
              playClick();
              setTemplateModal(true);
            }}
            className="!px-3 !py-1.5 !text-xs"
          >
            <IconSparkles size={14} /> {t('programTemplateBtn')}
          </Btn>
          <Btn
            kind="primary"
            onClick={() => {
              playClick();
              setCourseModal({ mode: 'add' });
            }}
            className="!px-3.5 !py-1.5 !text-xs"
          >
            <IconPlus size={14} /> {t('addCourseBtn')}
          </Btn>
          <TopControls />
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-6xl space-y-6">
          {/* 4 Animated KPI Bento Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* GNO / 4.00 */}
            <div className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
              <div className={`text-xs font-medium uppercase tracking-wide ${c.sub}`}>{t('kpiGpa')}</div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className={`text-3xl font-extrabold tabular-nums ${summary.gpa !== null ? c.primaryText : c.sub}`}>
                  {summary.gpa !== null ? fmt2(animGpa) : '—'}
                </span>
                <span className={`text-xs font-medium ${c.sub}`}>/ 4.00</span>
              </div>
              <div className={`mt-1.5 text-[11px] ${c.sub}`}>
                {summary.gpa === null
                  ? t('kpiGpaEmpty')
                  : summary.gpa >= 3.5
                    ? t('kpiHonorHigh')
                    : summary.gpa >= 3.0
                      ? t('kpiHonor')
                      : t('kpiGpaCredits', { n: summary.gpaCredits })}
              </div>
            </div>

            {/* 100-Point Weighted Avg */}
            <div className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
              <div className={`text-xs font-medium uppercase tracking-wide ${c.sub}`}>{t('kpiAvg100')}</div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className={`text-3xl font-extrabold tabular-nums ${summary.avg100 !== null ? c.text : c.sub}`}>
                  {summary.avg100 !== null ? fmt2(animAvg100) : '—'}
                </span>
                <span className={`text-xs font-medium ${c.sub}`}>/ 100</span>
              </div>
              <div className={`mt-1.5 text-[11px] ${c.sub}`}>{t('kpiAvg100Sub')}</div>
            </div>

            {/* Completed AKTS / Target */}
            <div className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
              <div className={`text-xs font-medium uppercase tracking-wide ${c.sub}`}>{t('kpiCredits')}</div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className={`text-3xl font-extrabold tabular-nums ${c.correctText}`}>
                  {Math.round(animCredits)}
                </span>
                <span className={`text-xs font-medium ${c.sub}`}>/ {summary.targetCredits} AKTS</span>
              </div>
              <div className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${isDark ? 'bg-[#2D2F33]' : 'bg-[#DADCE0]'}`}>
                <div
                  style={{
                    width: entered ? `${creditPct}%` : '0%',
                    backgroundColor: greenCol,
                    transition: 'width 700ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                  className="h-full rounded-full"
                />
              </div>
            </div>

            {/* Course Status Breakdown */}
            <div className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
              <div className={`text-xs font-medium uppercase tracking-wide ${c.sub}`}>{t('kpiCourseSummary')}</div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className={`rounded-full border px-2.5 py-0.5 ${c.correctBox} ${c.correctText}`}>
                  {summary.counts.passed} {t('coursePassed')}
                </span>
                <span
                  className={`rounded-full border px-2.5 py-0.5 ${
                    isDark ? 'border-[#243B5E] bg-[#14233B] text-[#60A5FA]' : 'border-[#AECBFA] bg-[#E8F0FE] text-[#1A73E8]'
                  }`}
                >
                  {summary.counts.active} {t('courseActive')}
                </span>
                <span className={`rounded-full border px-2.5 py-0.5 ${c.border} ${c.sub}`}>
                  {summary.counts.planned} {t('coursePlanned')}
                </span>
                {summary.counts.failed > 0 && (
                  <span className={`rounded-full border px-2.5 py-0.5 ${c.wrongBox} ${c.dangerText}`}>
                    {summary.counts.failed} {t('courseFailed')}
                  </span>
                )}
              </div>
              <div className={`mt-2 text-[11px] ${c.sub}`}>
                {t('coursesTotalCount', { n: summary.counts.total })}
              </div>
            </div>
          </div>

          {/* 2 Animated Analytics Charts */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Term GPA & Cumulative GPA SVG Chart */}
            <div className={`rounded-2xl border p-5 lg:col-span-7 ${c.card} ${c.border}`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className={`text-sm font-bold ${c.text}`}>{t('chartTermGpaTitle')}</h2>
                  <p className={`text-xs ${c.sub}`}>{t('chartTermGpaSub')}</p>
                </div>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="flex items-center gap-1.5">
                    <span style={{ backgroundColor: blueCol }} className="h-2.5 w-2.5 rounded-full" />
                    <span className={c.sub}>{t('termGpaShort')}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span style={{ backgroundColor: greenCol }} className="h-2.5 w-2.5 rounded-full" />
                    <span className={c.sub}>{t('cumGpaShort')}</span>
                  </span>
                </div>
              </div>

              <div className="relative">
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full overflow-visible">
                  {[0, 1, 2, 3, 4].map((tick) => {
                    const y = padT + plotH - (tick / 4) * plotH;
                    return (
                      <g key={tick}>
                        <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke={gridStroke} strokeDasharray="3 4" />
                        <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill={axisText}>
                          {tick.toFixed(1)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Passing 2.0 reference line */}
                  <line
                    x1={padL}
                    y1={padT + plotH - (2 / 4) * plotH}
                    x2={chartW - padR}
                    y2={padT + plotH - (2 / 4) * plotH}
                    stroke="#F59E0B"
                    strokeOpacity="0.45"
                    strokeDasharray="4 4"
                  />

                  {chartPoints.length >= 2 && (
                    <>
                      <path
                        ref={dnoPathRef}
                        d={dnoPath}
                        fill="none"
                        stroke={blueCol}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={
                          dnoLen > 0
                            ? {
                                strokeDasharray: dnoLen,
                                strokeDashoffset: entered ? 0 : dnoLen,
                                transition: 'stroke-dashoffset 800ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }
                            : undefined
                        }
                      />
                      <path
                        ref={gnoPathRef}
                        d={gnoPath}
                        fill="none"
                        stroke={greenCol}
                        strokeWidth="2"
                        strokeDasharray={gnoLen > 0 ? undefined : '5 4'}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={
                          gnoLen > 0
                            ? {
                                strokeDasharray: gnoLen,
                                strokeDashoffset: entered ? 0 : gnoLen,
                                transition: 'stroke-dashoffset 900ms cubic-bezier(0.22, 1, 0.36, 1) 100ms',
                              }
                            : undefined
                        }
                      />
                    </>
                  )}

                  {chartPoints.map((pt, i) => (
                    <g
                      key={pt.term.termKey}
                      onMouseEnter={() => setHoveredTermIdx(i)}
                      onMouseLeave={() => setHoveredTermIdx(null)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.yDno}
                        r={hoveredTermIdx === i ? 6 : 4.5}
                        fill={blueCol}
                        stroke={isDark ? '#1E1F22' : '#FFFFFF'}
                        strokeWidth="2"
                        style={{
                          opacity: entered ? 1 : 0,
                          transition: `opacity 300ms ease ${150 + i * 70}ms`,
                        }}
                      />
                      <circle
                        cx={pt.x}
                        cy={pt.yGno}
                        r={hoveredTermIdx === i ? 5 : 3.5}
                        fill={greenCol}
                        stroke={isDark ? '#1E1F22' : '#FFFFFF'}
                        strokeWidth="1.5"
                        style={{
                          opacity: entered ? 1 : 0,
                          transition: `opacity 300ms ease ${220 + i * 70}ms`,
                        }}
                      />
                      <text x={pt.x} y={chartH - 10} textAnchor="middle" fontSize="10" fill={axisText}>
                        D{pt.term.termIndex}
                      </text>
                    </g>
                  ))}

                  {!chartPoints.length && (
                    <text x={chartW / 2} y={chartH / 2} textAnchor="middle" fontSize="12" fill={axisText}>
                      {t('chartNoGradesYet')}
                    </text>
                  )}
                </svg>

                {hoveredTermIdx !== null && chartPoints[hoveredTermIdx] && (
                  <div
                    className={`pointer-events-none absolute right-2 top-2 rounded-xl border px-3 py-2 text-xs shadow-lg ${c.card} ${c.border}`}
                  >
                    <div className={`font-bold ${c.text}`}>{chartPoints[hoveredTermIdx].term.termLabel}</div>
                    <div className="mt-1 space-y-0.5">
                      <div style={{ color: blueCol }}>
                        {t('termGpaShort')}: <strong>{fmt2(chartPoints[hoveredTermIdx].term.termGpa)}</strong>
                      </div>
                      <div style={{ color: greenCol }}>
                        {t('cumGpaShort')}: <strong>{fmt2(chartPoints[hoveredTermIdx].term.cumulativeGpa)}</strong>
                      </div>
                      <div className={c.sub}>{chartPoints[hoveredTermIdx].term.gpaCredits} AKTS</div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Letter Grade Distribution (AA..FF animated bars) */}
            <div className={`rounded-2xl border p-5 lg:col-span-5 ${c.card} ${c.border}`}>
              <div className="mb-3">
                <h2 className={`text-sm font-bold ${c.text}`}>{t('chartLetterDistTitle')}</h2>
                <p className={`text-xs ${c.sub}`}>{t('chartLetterDistSub')}</p>
              </div>
              <div className="space-y-1.5">
                {summary.letterDistribution.map((row, idx) => {
                  const col = getLetterColors(row.letter, isDark);
                  const pct = row.count > 0 ? Math.max(6, (row.count / maxLetterCount) * 100) : 0;
                  return (
                    <div key={row.letter} className="flex items-center gap-2.5 text-xs">
                      <span
                        style={{ color: row.count > 0 ? col.text : axisText }}
                        className="w-7 text-right font-bold"
                      >
                        {row.letter}
                      </span>
                      <div className={`h-3 flex-1 overflow-hidden rounded-full ${isDark ? 'bg-[#16171A]' : 'bg-[#F1F3F4]'}`}>
                        <div
                          style={{
                            width: entered ? `${pct}%` : '0%',
                            backgroundColor: col.text,
                            transition: `width 550ms cubic-bezier(0.22, 1, 0.36, 1) ${idx * 35}ms`,
                          }}
                          className="h-full rounded-full"
                        />
                      </div>
                      <span className={`w-6 text-right tabular-nums ${row.count > 0 ? c.text : c.sub}`}>
                        {row.count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Filter Tabs + Term Filter */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className={`inline-flex rounded-full border p-1 ${c.card} ${c.border}`}>
              {[
                ['all', t('filterAll')],
                ['active', t('courseFilterActive')],
                ['completed', t('courseFilterCompleted')],
                ['planned', t('courseFilterPlanned')],
              ].map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    playClick();
                    setStatusFilter(id);
                  }}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                    statusFilter === id ? c.primaryBg + ' text-[#FFFFFF]' : `${c.sub} ${c.cardHover}`
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {summary.terms.length > 0 && (
              <select
                value={termFilter}
                onChange={(e) => setTermFilter(e.target.value)}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-medium outline-none ${c.input}`}
              >
                <option value="all">{t('allTermsFilter')}</option>
                {summary.terms.map((tm) => (
                  <option key={tm.termKey} value={tm.termIndex}>
                    {tm.termLabel}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Empty State OR Term-Grouped Course Cards */}
          {(db.courses || []).length === 0 ? (
            <div className={`rounded-2xl border border-dashed p-10 text-center ${c.card} ${c.border}`}>
              <div
                className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${
                  isDark ? 'bg-[#14233B] text-[#60A5FA]' : 'bg-[#E8F0FE] text-[#1A73E8]'
                }`}
              >
                <IconGraduationCap size={24} />
              </div>
              <h3 className={`text-base font-bold ${c.text}`}>{t('coursesEmptyTitle')}</h3>
              <p className={`mx-auto mt-1 max-w-md text-xs ${c.sub}`}>{t('coursesEmptyDesc')}</p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <Btn kind="primary" onClick={() => setTemplateModal(true)}>
                  <IconSparkles size={15} /> {t('programTemplateBtn')}
                </Btn>
                <Btn kind="outline" onClick={() => setCourseModal({ mode: 'add' })}>
                  <IconPlus size={15} /> {t('addCourseBtn')}
                </Btn>
              </div>
            </div>
          ) : visibleTerms.length === 0 ? (
            <div className={`rounded-2xl border p-8 text-center text-sm ${c.card} ${c.border} ${c.sub}`}>
              {t('coursesNoFilterMatch')}
            </div>
          ) : (
            <div className="space-y-5">
              {visibleTerms.map((tm) => (
                <div key={tm.termKey} className={`overflow-hidden rounded-2xl border ${c.card} ${c.border}`}>
                  {/* Term Header */}
                  <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3 ${c.border} ${isDark ? 'bg-[#18191C]' : 'bg-[#F8F9FA]'}`}>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className={`text-sm font-bold ${c.text}`}>{tm.termLabel}</span>
                      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${c.border} ${c.sub}`}>
                        {tm.termCredits} AKTS
                      </span>
                      {tm.termGpa !== null && (
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                            isDark ? 'border-[#243B5E] bg-[#14233B] text-[#60A5FA]' : 'border-[#AECBFA] bg-[#E8F0FE] text-[#1A73E8]'
                          }`}
                        >
                          {t('termGpaShort')}: {fmt2(tm.termGpa)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playClick();
                        setCourseModal({
                          mode: 'add',
                          presetTerm: { termIndex: tm.termIndex, termLabel: tm.termLabel },
                        });
                      }}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${c.outlineBtn}`}
                    >
                      <IconPlus size={12} /> {t('addCourseToTerm')}
                    </button>
                  </div>

                  {/* Course Rows */}
                  <div className={`divide-y ${isDark ? 'divide-[#2D2F33]' : 'divide-[#DADCE0]'}`}>
                    {tm.courses.map(({ course, result, isSuperseded }) => {
                      const col = course.color || DEFAULT_FOLDER_COLOR;
                      const lc = getLetterColors(result.letter, isDark);
                      const linkedFolder = course.linkedFolderId ? folderMap.get(course.linkedFolderId) : null;
                      return (
                        <div
                          key={course.id}
                          className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors ${c.cardHover} ${
                            isSuperseded ? 'opacity-55' : ''
                          }`}
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <span
                              style={{
                                backgroundColor: hexToRgba(col, isDark ? 0.18 : 0.12),
                                color: col,
                              }}
                              className="flex h-9 w-9 flex-none items-center justify-center rounded-xl"
                            >
                              <FolderIcon icon={course.icon || 'book-open'} size={18} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`truncate text-sm font-semibold ${c.text}`}>{course.name}</span>
                                {course.code && (
                                  <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-mono ${c.border} ${c.sub}`}>
                                    {course.code}
                                  </span>
                                )}
                                <span className={`text-[11px] ${c.sub}`}>{course.credits} AKTS</span>
                                {isSuperseded && (
                                  <span className={`rounded-full border px-2 py-0.5 text-[10px] ${c.border} ${c.sub}`}>
                                    {t('courseRepeatedOld')}
                                  </span>
                                )}
                              </div>
                              <div className={`mt-0.5 flex flex-wrap items-center gap-2 text-xs ${c.sub}`}>
                                <span>
                                  {t('gradeMidterm')}: <strong className={c.text}>{result.midterm ?? '—'}</strong>
                                </span>
                                <span>·</span>
                                <span>
                                  {result.finalSource === 'summer'
                                    ? t('gradeSummer')
                                    : result.finalSource === 'resit'
                                      ? t('gradeResit')
                                      : t('gradeFinal')}
                                  : <strong className={c.text}>{result.effectiveFinal ?? '—'}</strong>
                                </span>
                                {result.numericScore !== null && (
                                  <>
                                    <span>·</span>
                                    <span>
                                      {t('gradeSuccessScore')}: <strong className={c.text}>{fmt2(result.numericScore)}</strong>
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {result.letter ? (
                              <span
                                style={{
                                  backgroundColor: lc.bg,
                                  borderColor: lc.border,
                                  color: lc.text,
                                }}
                                className="rounded-full border px-2.5 py-0.5 text-xs font-bold"
                              >
                                {result.letter} · {result.points.toFixed(1)}
                              </span>
                            ) : (
                              <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${c.border} ${c.sub}`}>
                                {course.status === 'planned' ? t('coursePlanned') : t('courseActive')}
                              </span>
                            )}

                            {linkedFolder && onOpenFolder && (
                              <button
                                type="button"
                                onClick={() => {
                                  playClick();
                                  onOpenFolder(linkedFolder.id);
                                }}
                                title={t('courseOpenFolder')}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${c.outlineBtn}`}
                              >
                                <IconFolder size={12} /> {t('courseFolderBtn')}
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                playClick();
                                setCourseModal({ mode: 'edit', course });
                              }}
                              title={t('edit')}
                              className={`rounded-full p-1.5 ${c.ghostBtn}`}
                            >
                              <IconPencil size={14} />
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                playClick();
                                actions.deleteCourse(course.id);
                                toast(t('courseDeleted'));
                              }}
                              title={t('delete')}
                              className={`rounded-full p-1.5 ${c.ghostBtn} ${c.dangerText}`}
                            >
                              <IconTrash size={14} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Course Modal */}
      {courseModal && (
        <CourseFormModal
          mode={courseModal.mode}
          course={courseModal.course}
          presetTerm={courseModal.presetTerm}
          allCourses={db.courses || []}
          rootFolders={rootFolders}
          linkedFolderIds={linkedFolderIds}
          defaultMw={defaultMw}
          defaultFw={defaultFw}
          onClose={() => setCourseModal(null)}
          onSave={handleSaveCourse}
        />
      )}

      {/* Program Template Wizard Modal */}
      {templateModal && (
        <ProgramTemplateModal
          onClose={() => setTemplateModal(false)}
          onApply={handleApplyTemplate}
        />
      )}

      {/* Grade Scale & Defaults Modal */}
      {scaleModal && (
        <GradeScaleModal
          gradeScale={gradeScale}
          defaultMw={defaultMw}
          defaultFw={defaultFw}
          targetCredits={targetCredits}
          onClose={() => setScaleModal(false)}
          onSave={(patch) => {
            actions.setSettings(patch);
            toast(t('gradeScaleSaved'));
            setScaleModal(false);
          }}
        />
      )}
    </div>
  );
}

function CourseFormModal({
  mode,
  course,
  presetTerm,
  allCourses,
  rootFolders,
  linkedFolderIds,
  defaultMw,
  defaultFw,
  onClose,
  onSave,
}) {
  const { c, t, themeName } = useApp();
  const isDark = themeName === 'dark';
  const unlinkedFolders = rootFolders.filter(
    (f) => !linkedFolderIds.has(f.id) || (course && f.id === course.linkedFolderId)
  );

  const [form, setForm] = useState(() => ({
    name: course?.name || '',
    code: course?.code || '',
    credits: course?.credits ?? 5,
    termIndex: course?.termIndex ?? presetTerm?.termIndex ?? 1,
    termLabel: course?.termLabel || presetTerm?.termLabel || '1. Dönem — Güz',
    status: course?.status || 'active',
    color: course?.color || DEFAULT_FOLDER_COLOR,
    icon: course?.icon || 'book-open',
    midterm: course?.midterm ?? '',
    final: course?.final ?? '',
    resit: course?.resit ?? '',
    summerSchool: course?.summerSchool ?? '',
    midtermWeight: course?.midtermWeight ?? defaultMw,
    finalWeight: course?.finalWeight ?? defaultFw,
    manualLetterGrade: course?.manualLetterGrade || '',
    isRepeatedFromId: course?.isRepeatedFromId || '',
    folderAction: course ? (course.linkedFolderId ? 'link' : 'none') : 'create',
    linkedFolderId: course?.linkedFolderId || unlinkedFolders[0]?.id || '',
    createMissingSubs: true,
  }));

  const inputCls = `w-full rounded-xl border px-3 py-2 text-sm outline-none ${c.input}`;
  const set = (p) => setForm((prev) => ({ ...prev, ...p }));

  return (
    <Modal
      onClose={onClose}
      title={mode === 'edit' ? t('editCourseTitle') : t('addCourseTitle')}
      width="max-w-2xl"
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn kind="primary" disabled={!form.name.trim()} onClick={() => onSave(form)}>
            {t('save')}
          </Btn>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('courseNameLabel')}</label>
            <input
              autoFocus
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
              placeholder={t('courseNamePlaceholder')}
              className={inputCls}
            />
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('courseCodeLabel')}</label>
            <input
              value={form.code}
              onChange={(e) => set({ code: e.target.value })}
              placeholder="WEB201U"
              className={inputCls}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('courseTermLabel')}</label>
            <select
              value={form.termIndex}
              onChange={(e) => {
                const idx = Number(e.target.value);
                const preset = TERM_PRESETS_TR.find((x) => x.termIndex === idx);
                set({ termIndex: idx, termLabel: preset ? preset.termLabel : `${idx}. Dönem` });
              }}
              className={inputCls}
            >
              {TERM_PRESETS_TR.map((tp) => (
                <option key={tp.termIndex} value={tp.termIndex}>
                  {tp.termLabel}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('courseCreditsLabel')}</label>
            <input
              type="number"
              min="0"
              max="30"
              step="0.5"
              value={form.credits}
              onChange={(e) => set({ credits: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('courseStatusLabel')}</label>
            <select value={form.status} onChange={(e) => set({ status: e.target.value })} className={inputCls}>
              <option value="active">{t('courseActive')}</option>
              <option value="completed">{t('courseFilterCompleted')}</option>
              <option value="planned">{t('coursePlanned')}</option>
            </select>
          </div>
        </div>

        {/* Grades Row */}
        <div className="grid gap-3 sm:grid-cols-5">
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('gradeMidterm')}</label>
            <input type="number" min="0" max="100" value={form.midterm} onChange={(e) => set({ midterm: e.target.value })} className={inputCls} placeholder="—" />
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('gradeFinal')}</label>
            <input type="number" min="0" max="100" value={form.final} onChange={(e) => set({ final: e.target.value })} className={inputCls} placeholder="—" />
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('gradeResit')}</label>
            <input type="number" min="0" max="100" value={form.resit} onChange={(e) => set({ resit: e.target.value })} className={inputCls} placeholder="—" />
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('gradeSummer')}</label>
            <input type="number" min="0" max="100" value={form.summerSchool} onChange={(e) => set({ summerSchool: e.target.value })} className={inputCls} placeholder="—" />
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('gradeManualShort')}</label>
            <select value={form.manualLetterGrade} onChange={(e) => set({ manualLetterGrade: e.target.value })} className={inputCls}>
              <option value="">{t('autoLetter')}</option>
              {ALL_LETTERS.map((L) => (
                <option key={L} value={L}>
                  {L}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Folder Linking Options */}
        <div className={`rounded-xl border p-3.5 space-y-2.5 ${c.border} ${isDark ? 'bg-[#18191C]' : 'bg-[#F8F9FA]'}`}>
          <div className={`flex items-center gap-1.5 text-xs font-semibold ${c.text}`}>
            <IconLink size={13} /> {t('courseFolderLinkTitle')}
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            {[
              ['create', t('courseFolderCreateAuto')],
              ['link', t('courseFolderLinkExisting')],
              ['none', t('courseFolderLinkNone')],
            ].map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                disabled={val === 'link' && !unlinkedFolders.length}
                onClick={() => set({ folderAction: val })}
                className={`rounded-full border px-3 py-1 font-medium disabled:opacity-40 ${
                  form.folderAction === val
                    ? `${c.primaryBg} border-transparent text-[#FFFFFF]`
                    : `${c.outlineBtn}`
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
          {form.folderAction === 'link' && unlinkedFolders.length > 0 && (
            <div className="space-y-2 pt-1">
              <select
                value={form.linkedFolderId}
                onChange={(e) => set({ linkedFolderId: e.target.value })}
                className={inputCls}
              >
                {unlinkedFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <label className={`flex cursor-pointer items-center gap-2 text-xs ${c.sub}`}>
                <input
                  type="checkbox"
                  checked={form.createMissingSubs}
                  onChange={(e) => set({ createMissingSubs: e.target.checked })}
                  className="accent-[#4285F4]"
                />
                {t('courseCreateMissingSubs')}
              </label>
            </div>
          )}
        </div>

        {/* Icon & Color Picker */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('folderColorLabel')}</label>
            <div className="flex flex-wrap gap-2">
              {FOLDER_COLORS.map((sw) => (
                <button
                  key={sw.hex}
                  type="button"
                  onClick={() => set({ color: sw.hex })}
                  style={{
                    backgroundColor: sw.hex,
                    boxShadow: form.color === sw.hex ? `0 0 0 2px ${isDark ? '#1E1F22' : '#FFFFFF'}, 0 0 0 4px ${sw.hex}` : 'none',
                  }}
                  className="h-6 w-6 rounded-full transition-transform hover:scale-110"
                />
              ))}
            </div>
          </div>
          <div>
            <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('folderIconLabel')}</label>
            <div className="flex flex-wrap gap-1.5">
              {FOLDER_ICONS.slice(0, 12).map((ic) => (
                <button
                  key={ic.id}
                  type="button"
                  onClick={() => set({ icon: ic.id })}
                  style={
                    form.icon === ic.id
                      ? { backgroundColor: hexToRgba(form.color, 0.2), borderColor: form.color, color: form.color }
                      : undefined
                  }
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border ${
                    form.icon === ic.id ? '' : `${c.border} ${c.sub}`
                  }`}
                >
                  <FolderIcon icon={ic.id} size={14} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Repeated course optional link */}
        {allCourses.filter((x) => !course || x.id !== course.id).length > 0 && (
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('courseRepeatOfLabel')}</label>
            <select
              value={form.isRepeatedFromId}
              onChange={(e) => set({ isRepeatedFromId: e.target.value })}
              className={inputCls}
            >
              <option value="">{t('courseRepeatNone')}</option>
              {allCourses
                .filter((x) => !course || x.id !== course.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.termLabel} — {x.name}
                  </option>
                ))}
            </select>
          </div>
        )}
      </div>
    </Modal>
  );
}

function ProgramTemplateModal({ onClose, onApply }) {
  const { c, t, lang, themeName } = useApp();
  const isDark = themeName === 'dark';
  const [templateId, setTemplateId] = useState(PROGRAM_TEMPLATES[0].id);
  const [rows, setRows] = useState(() =>
    PROGRAM_TEMPLATES[0].courses.map((crs, i) => ({ ...crs, _key: `r-${i}`, checked: true, status: 'planned' }))
  );
  const [createFolders, setCreateFolders] = useState(true);
  const [targetCreds, setTargetCreds] = useState(PROGRAM_TEMPLATES[0].targetCredits);

  const selectTemplate = (id) => {
    const tpl = PROGRAM_TEMPLATES.find((x) => x.id === id) || PROGRAM_TEMPLATES[0];
    setTemplateId(tpl.id);
    setTargetCreds(tpl.targetCredits);
    setRows(tpl.courses.map((crs, i) => ({ ...crs, _key: `${tpl.id}-${i}-${Date.now()}`, checked: true, status: 'planned' })));
  };

  const updateRow = (key, patch) => setRows((prev) => prev.map((r) => (r._key === key ? { ...r, ...patch } : r)));
  const addRow = () =>
    setRows((prev) => [
      ...prev,
      {
        _key: `custom-${Date.now()}-${prev.length}`,
        code: '',
        name: '',
        termIndex: 1,
        termLabel: '1. Dönem — Güz',
        credits: 5,
        icon: 'book-open',
        color: '#4285F4',
        checked: true,
        status: 'planned',
      },
    ]);

  const selectedCount = rows.filter((r) => r.checked && r.name.trim()).length;

  return (
    <Modal
      onClose={onClose}
      title={t('programTemplateTitle')}
      width="max-w-3xl"
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn
            kind="primary"
            disabled={selectedCount === 0}
            onClick={() => onApply({ rows, createFolders, targetCreds })}
          >
            <IconCheck size={15} /> {t('programTemplateImportBtn', { n: selectedCount })}
          </Btn>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-3">
          {PROGRAM_TEMPLATES.map((tpl) => {
            const active = tpl.id === templateId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => selectTemplate(tpl.id)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? isDark
                      ? 'border-[#4285F4] bg-[#14233B]'
                      : 'border-[#1A73E8] bg-[#E8F0FE]'
                    : `${c.border} ${c.cardHover}`
                }`}
              >
                <div className={`text-xs font-bold ${c.text}`}>{lang === 'tr' ? tpl.nameTr : tpl.nameEn}</div>
                <div className={`mt-1 text-[11px] leading-snug ${c.sub}`}>{lang === 'tr' ? tpl.descTr : tpl.descEn}</div>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className={`flex cursor-pointer items-center gap-2 text-xs ${c.text}`}>
            <input
              type="checkbox"
              checked={createFolders}
              onChange={(e) => setCreateFolders(e.target.checked)}
              className="accent-[#4285F4]"
            />
            {t('templateCreateFolders')}
          </label>
          <button type="button" onClick={addRow} className={`inline-flex items-center gap-1 text-xs font-semibold ${c.primaryText}`}>
            <IconPlus size={13} /> {t('templateAddRow')}
          </button>
        </div>

        <div className={`max-h-72 space-y-1.5 overflow-y-auto rounded-xl border p-2.5 ${c.border} ${isDark ? 'bg-[#131314]' : 'bg-[#F8F9FA]'}`}>
          {rows.map((r) => (
            <div key={r._key} className="grid grid-cols-[22px_74px_1fr_92px_58px] items-center gap-2">
              <input
                type="checkbox"
                checked={r.checked}
                onChange={(e) => updateRow(r._key, { checked: e.target.checked })}
                className="accent-[#4285F4]"
              />
              <input
                value={r.code}
                onChange={(e) => updateRow(r._key, { code: e.target.value })}
                placeholder="KOD"
                className={`rounded-lg border px-2 py-1 text-xs outline-none ${c.input}`}
              />
              <input
                value={r.name}
                onChange={(e) => updateRow(r._key, { name: e.target.value })}
                placeholder={t('courseNamePlaceholder')}
                className={`rounded-lg border px-2 py-1 text-xs outline-none ${c.input}`}
              />
              <select
                value={r.termIndex}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  const preset = TERM_PRESETS_TR.find((x) => x.termIndex === idx);
                  updateRow(r._key, { termIndex: idx, termLabel: preset ? preset.termLabel : `${idx}. Dönem` });
                }}
                className={`rounded-lg border px-1.5 py-1 text-[11px] outline-none ${c.input}`}
              >
                {TERM_PRESETS_TR.map((tp) => (
                  <option key={tp.termIndex} value={tp.termIndex}>
                    D{tp.termIndex}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min="0"
                max="30"
                value={r.credits}
                onChange={(e) => updateRow(r._key, { credits: Number(e.target.value) || 0 })}
                className={`rounded-lg border px-2 py-1 text-center text-xs outline-none ${c.input}`}
              />
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function GradeScaleModal({ gradeScale, defaultMw, defaultFw, targetCredits, onClose, onSave }) {
  const { c, t, themeName } = useApp();
  const isDark = themeName === 'dark';
  const [rows, setRows] = useState(() => gradeScale.map((x) => ({ ...x })));
  const [mw, setMw] = useState(defaultMw);
  const [fw, setFw] = useState(defaultFw);
  const [creds, setCreds] = useState(targetCredits);

  const updateRow = (idx, patch) => setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  return (
    <Modal
      onClose={onClose}
      title={t('gradeScaleModalTitle')}
      width="max-w-2xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Btn
            kind="outline"
            onClick={() => {
              setRows(DEFAULT_GRADE_SCALE.map((x) => ({ ...x })));
              setMw(30);
              setFw(70);
              setCreds(120);
            }}
          >
            <IconRefresh size={14} /> {t('gradeScaleReset')}
          </Btn>
          <div className="flex items-center gap-2">
            <Btn kind="outline" onClick={onClose}>
              {t('cancel')}
            </Btn>
            <Btn
              kind="primary"
              onClick={() =>
                onSave({
                  gradeScale: normalizeGradeScale(rows),
                  defaultMidtermWeight: Math.max(0, Math.min(100, Number(mw) || 30)),
                  defaultFinalWeight: Math.max(0, Math.min(100, Number(fw) || 70)),
                  targetCredits: Math.max(1, Number(creds) || 120),
                })
              }
            >
              {t('save')}
            </Btn>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className={`rounded-xl border px-3.5 py-2.5 text-xs ${isDark ? 'border-[#243B5E] bg-[#14233B] text-[#8AB4F8]' : 'border-[#AECBFA] bg-[#E8F0FE] text-[#1A73E8]'}`}>
          {t('gradeScaleBellCurveNote')}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('defaultMidtermWeightLabel')}</label>
            <input
              type="number"
              min="0"
              max="100"
              value={mw}
              onChange={(e) => {
                const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                setMw(v);
                setFw(100 - v);
              }}
              className={`w-full rounded-xl border px-3 py-1.5 text-sm outline-none ${c.input}`}
            />
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('defaultFinalWeightLabel')}</label>
            <input
              type="number"
              min="0"
              max="100"
              value={fw}
              onChange={(e) => {
                const v = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                setFw(v);
                setMw(100 - v);
              }}
              className={`w-full rounded-xl border px-3 py-1.5 text-sm outline-none ${c.input}`}
            />
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('targetCreditsLabel')}</label>
            <input
              type="number"
              min="30"
              max="400"
              value={creds}
              onChange={(e) => setCreds(Number(e.target.value) || 120)}
              className={`w-full rounded-xl border px-3 py-1.5 text-sm outline-none ${c.input}`}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {rows.map((r, idx) => {
            const col = getLetterColors(r.letter, isDark);
            return (
              <div key={r.letter} className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${c.border}`}>
                <span style={{ color: col.text }} className="w-7 text-xs font-bold">
                  {r.letter}
                </span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={r.minScore}
                  onChange={(e) => updateRow(idx, { minScore: Number(e.target.value) || 0 })}
                  title={t('minScoreLabel')}
                  className={`w-14 rounded-lg border px-1.5 py-1 text-center text-xs outline-none ${c.input}`}
                />
                <input
                  type="number"
                  min="0"
                  max="4"
                  step="0.1"
                  value={r.points}
                  onChange={(e) => updateRow(idx, { points: Number(e.target.value) || 0 })}
                  title={t('gradePointsLabel')}
                  className={`w-14 rounded-lg border px-1.5 py-1 text-center text-xs outline-none ${c.input}`}
                />
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
