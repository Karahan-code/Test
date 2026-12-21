import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, TopControls } from '../components/ui';
import { NavButtons } from '../components/NavButtons';
import { FolderIcon } from '../components/FolderIcons';
import {
  IconBarChart,
  IconFlame,
  IconPlay,
  IconTarget,
  IconTrophy,
} from '../components/Icons';
import { playClick } from '../sound';
import {
  DEFAULT_FOLDER_COLOR,
  fmt2,
  formatDate,
  formatDateTime,
  getFolderAncestors,
  getFolderIconColor,
  hexToRgba,
  toLocalDateKey,
} from '../utils';

/** Smooth requestAnimationFrame count-up hook (~650ms ease-out cubic), restarts on animKey change. */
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
      const elapsed = now - start;
      const p = Math.min(1, elapsed / duration);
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

function computeStudyStreak(attempts) {
  const daySet = new Set();
  for (const a of attempts) {
    const k = toLocalDateKey(a.date);
    if (k) daySet.add(k);
  }
  if (!daySet.size) return 0;

  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  let todayKey = toLocalDateKey(cursor);
  if (!daySet.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
    todayKey = toLocalDateKey(cursor);
    if (!daySet.has(todayKey)) return 0;
  }

  let streak = 0;
  while (daySet.has(toLocalDateKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/**
 * Generates clean, non-duplicate X-axis labels for the Score Trend chart.
 * When multiple displayed ticks fall on the same day, appends attempt sequence (#1, #2) or HH:MM.
 */
export function computeSmartTickLabels(points, lang) {
  if (!points.length) return new Map();
  const maxTicks = 6;
  const indices = [];
  if (points.length <= maxTicks) {
    for (let i = 0; i < points.length; i++) indices.push(i);
  } else {
    const step = (points.length - 1) / (maxTicks - 1);
    for (let t = 0; t < maxTicks; t++) {
      const idx = Math.round(t * step);
      if (!indices.includes(idx)) indices.push(idx);
    }
  }

  const baseDates = indices.map((idx) => {
    const d = points[idx].attempt.date;
    return {
      idx,
      dayKey: toLocalDateKey(d) || String(idx),
      shortDate: formatDate(d, lang).replace(/,?\s+20\d{2}$/, ''),
      timeStr: (() => {
        try {
          return new Date(d).toLocaleTimeString(lang === 'tr' ? 'tr-TR' : 'en-US', {
            hour: '2-digit',
            minute: '2-digit',
          });
        } catch {
          return '';
        }
      })(),
    };
  });

  // Count how many selected ticks share each calendar day
  const dayCounts = {};
  for (const item of baseDates) dayCounts[item.dayKey] = (dayCounts[item.dayKey] || 0) + 1;

  const daySeq = {};
  const labels = new Map();
  const distinctDays = Object.keys(dayCounts).length;

  for (const item of baseDates) {
    if (dayCounts[item.dayKey] > 1) {
      daySeq[item.dayKey] = (daySeq[item.dayKey] || 0) + 1;
      // If ALL ticks are on the exact same day, show concise "20 Ara · #1" or time; otherwise "#1"
      labels.set(
        item.idx,
        distinctDays === 1
          ? `${item.shortDate} · #${daySeq[item.dayKey]}`
          : `${item.shortDate} #${daySeq[item.dayKey]}`
      );
    } else {
      labels.set(item.idx, item.shortDate);
    }
  }
  return labels;
}

const HEATMAP_DARK = ['#16171A', '#133A23', '#1E6138', '#298A4D', '#34A853'];
const HEATMAP_LIGHT = ['#EBEDF0', '#C6E9CE', '#7FD195', '#3DAE5D', '#1E8E3E'];

function heatLevel(count) {
  if (!count || count <= 0) return 0;
  if (count < 10) return 1;
  if (count < 25) return 2;
  if (count < 50) return 3;
  return 4;
}

export function StatisticsView({ nav, onPracticeFolder }) {
  const { db, c, t, lang, themeName, scoring, settings, actions } = useApp();
  const isDark = themeName === 'dark';

  const [folderFilter, setFolderFilter] = useState('all'); // 'all' | rootFolderId
  const [dateRange, setDateRange] = useState('all'); // '7d' | '30d' | 'all'
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [hoveredCell, setHoveredCell] = useState(null);
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetInput, setTargetInput] = useState(String(settings.targetScore ?? 50));

  // Fresh animation state triggered on every mount & filter change
  const animKey = `${folderFilter}:${dateRange}`;
  const [entered, setEntered] = useState(false);
  const lineRef = useRef(null);
  const [pathLen, setPathLen] = useState(0);

  const rootFolders = useMemo(
    () => (db.folders || []).filter((f) => !f.parentId).sort((a, b) => a.name.localeCompare(b.name, lang)),
    [db.folders, lang]
  );

  // Normalize all attempts (tests + mix exams) with root folder metadata
  const allAttempts = useMemo(() => {
    const list = [];
    for (const tst of db.tests) {
      const chain = tst.folderId ? getFolderAncestors(db.folders, tst.folderId) : [];
      const rootFolder = chain[0] || null;
      for (const a of tst.attempts || []) {
        list.push({
          ...a,
          testName: tst.name,
          rootFolderId: rootFolder?.id || '__unfiled',
          rootFolderName: rootFolder?.name || t('unfiled'),
          rootFolderColor: rootFolder?.color || (isDark ? '#64748B' : '#5F6368'),
          rootFolderIcon: rootFolder?.icon || 'folder',
          rootFolderIconColor: rootFolder ? getFolderIconColor(rootFolder) : isDark ? '#64748B' : '#5F6368',
        });
      }
    }
    for (const a of db.mixAttempts || []) {
      let rootFolder = null;
      if (Array.isArray(a.folderIds) && a.folderIds.length === 1) {
        const chain = getFolderAncestors(db.folders, a.folderIds[0]);
        rootFolder = chain[0] || null;
      }
      list.push({
        ...a,
        testName: a.testName || t('mixExam'),
        rootFolderId: rootFolder?.id || '__mix',
        rootFolderName: rootFolder?.name || t('mixExam'),
        rootFolderColor: rootFolder?.color || '#4285F4',
        rootFolderIcon: rootFolder?.icon || 'layers',
        rootFolderIconColor: rootFolder ? getFolderIconColor(rootFolder) : '#4285F4',
      });
    }
    return list.sort((a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime());
  }, [db.tests, db.folders, db.mixAttempts, t, isDark]);

  // Apply Subject + Date Range filters
  const filteredAttempts = useMemo(() => {
    const now = Date.now();
    const cutoff =
      dateRange === '7d' ? now - 7 * 86400000 : dateRange === '30d' ? now - 30 * 86400000 : 0;

    return allAttempts.filter((a) => {
      if (folderFilter !== 'all' && a.rootFolderId !== folderFilter) return false;
      if (cutoff > 0 && new Date(a.date || 0).getTime() < cutoff) return false;
      return true;
    });
  }, [allAttempts, folderFilter, dateRange]);

  const hasAttempts = filteredAttempts.length > 0;
  const maxScore = scoring.maxScore || 100;
  const targetScore = Math.max(1, Math.min(maxScore, Number(settings.targetScore) || 50));

  useEffect(() => {
    setTargetInput(String(targetScore));
  }, [targetScore]);

  const kpis = useMemo(() => {
    let solved = 0;
    let totalCorrect = 0;
    let totalWrong = 0;
    let totalBlank = 0;
    let pctSum = 0;
    for (const a of filteredAttempts) {
      const cor = Number(a.correct) || 0;
      const wrg = Number(a.wrong) || 0;
      const blk = Number(a.blank) || 0;
      solved += cor + wrg;
      totalCorrect += cor;
      totalWrong += wrg;
      totalBlank += blk;
      const max = Number(a.maxScore) > 0 ? Number(a.maxScore) : 100;
      pctSum += (Number(a.score) || 0) / max;
    }
    const avgScore = filteredAttempts.length ? (pctSum / filteredAttempts.length) * maxScore : null;
    const accuracy = totalCorrect + totalWrong > 0 ? (totalCorrect / (totalCorrect + totalWrong)) * 100 : 0;
    const streak = computeStudyStreak(filteredAttempts);
    return { solved, totalCorrect, totalWrong, totalBlank, avgScore, accuracy, streak, maxScore };
  }, [filteredAttempts, maxScore]);

  // Animated KPI numbers (re-triggers on mount & filter changes)
  const animSolved = useAnimatedNumber(kpis.solved, animKey);
  const animAvg = useAnimatedNumber(kpis.avgScore ?? 0, animKey);
  const animAcc = useAnimatedNumber(kpis.accuracy, animKey);
  const animStreak = useAnimatedNumber(kpis.streak, animKey);

  // Per-Folder Breakdown (respecting filters; always renders root folders at 0% or 3 placeholders)
  const folderBreakdown = useMemo(() => {
    const map = new Map();
    const relevantRoots =
      folderFilter === 'all' ? rootFolders : rootFolders.filter((rf) => rf.id === folderFilter);

    for (const rf of relevantRoots) {
      map.set(rf.id, {
        id: rf.id,
        name: rf.name,
        color: rf.color || DEFAULT_FOLDER_COLOR,
        icon: rf.icon || 'folder',
        iconColor: getFolderIconColor(rf),
        attempts: 0,
        pctSum: 0,
        correct: 0,
        wrong: 0,
        placeholder: false,
        isRealFolder: true,
      });
    }
    for (const a of filteredAttempts) {
      const key = a.rootFolderId;
      const prev = map.get(key) || {
        id: key,
        name: a.rootFolderName,
        color: a.rootFolderColor || DEFAULT_FOLDER_COLOR,
        icon: a.rootFolderIcon || 'folder',
        iconColor: a.rootFolderIconColor || a.rootFolderColor || DEFAULT_FOLDER_COLOR,
        attempts: 0,
        pctSum: 0,
        correct: 0,
        wrong: 0,
        placeholder: false,
        isRealFolder: !key.startsWith('__'),
      };
      const max = Number(a.maxScore) > 0 ? Number(a.maxScore) : 100;
      prev.attempts++;
      prev.pctSum += (Number(a.score) || 0) / max;
      prev.correct += Number(a.correct) || 0;
      prev.wrong += Number(a.wrong) || 0;
      map.set(key, prev);
    }

    const list = [...map.values()]
      .map((item) => {
        const avgPct = item.attempts ? (item.pctSum / item.attempts) * 100 : 0;
        const avgScore = (avgPct / 100) * maxScore;
        const acc = item.correct + item.wrong > 0 ? (item.correct / (item.correct + item.wrong)) * 100 : 0;
        return { ...item, avgPct, avgScore, acc };
      })
      .sort((a, b) => b.attempts - a.attempts || b.avgPct - a.avgPct || a.name.localeCompare(b.name));

    if (list.length > 0) return list;

    const mutedHex = isDark ? '#3C4043' : '#DADCE0';
    return [1, 2, 3].map((n) => ({
      id: `placeholder-${n}`,
      name: `${t('typeFolder')} ${n}`,
      color: mutedHex,
      icon: 'folder',
      iconColor: mutedHex,
      attempts: 0,
      avgPct: 0,
      avgScore: 0,
      acc: 0,
      placeholder: true,
      isRealFolder: false,
    }));
  }, [rootFolders, folderFilter, filteredAttempts, maxScore, isDark, t]);

  // Strongest & Needs Attention subjects (real folders with attempts)
  const { strongest, weakest } = useMemo(() => {
    const scored = folderBreakdown
      .filter((x) => !x.placeholder && x.attempts > 0)
      .sort((a, b) => b.avgPct - a.avgPct);
    if (!scored.length) return { strongest: null, weakest: null };
    return {
      strongest: scored[0],
      weakest: scored.length > 1 ? scored[scored.length - 1] : null,
    };
  }, [folderBreakdown]);

  // Score Trend SVG geometry
  const trend = useMemo(() => filteredAttempts.slice(-18), [filteredAttempts]);
  const recent = useMemo(() => [...filteredAttempts].reverse().slice(0, 10), [filteredAttempts]);

  const chartW = 660;
  const chartH = 220;
  const padL = 38;
  const padR = 24;
  const padT = 18;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const baseLineY = padT + plotH;

  const points = useMemo(() => {
    if (!trend.length) return [];
    return trend.map((a, i) => {
      const max = Number(a.maxScore) > 0 ? Number(a.maxScore) : 100;
      const pct = Math.max(0, Math.min(100, ((Number(a.score) || 0) / max) * 100));
      const x = trend.length === 1 ? padL + plotW / 2 : padL + (i / (trend.length - 1)) * plotW;
      const y = padT + (1 - pct / 100) * plotH;
      return { x, y, pct, attempt: a };
    });
  }, [trend, plotW, plotH]);

  const tickLabels = useMemo(() => computeSmartTickLabels(points, lang), [points, lang]);

  const linePath = useMemo(() => {
    if (!points.length) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1];
      const cur = points[i];
      const cx = ((prev.x + cur.x) / 2).toFixed(1);
      d += ` C ${cx} ${prev.y.toFixed(1)}, ${cx} ${cur.y.toFixed(1)}, ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
    }
    return d;
  }, [points]);

  const areaPath = useMemo(() => {
    if (points.length < 2) return '';
    const baseY = baseLineY.toFixed(1);
    return `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${baseY} L ${points[0].x.toFixed(1)} ${baseY} Z`;
  }, [linePath, points, baseLineY]);

  // Measure real SVG path length & trigger fresh draw animation on mount or filter change
  useEffect(() => {
    setEntered(false);
    setHoveredIdx(null);
    let len = 0;
    if (lineRef.current && typeof lineRef.current.getTotalLength === 'function') {
      try {
        len = lineRef.current.getTotalLength() || 0;
      } catch {
        len = 0;
      }
    }
    setPathLen(len);
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => setEntered(true));
    });
    return () => cancelAnimationFrame(id);
  }, [animKey, linePath]);

  // 16-week GitHub-style Activity Heatmap (16 cols x 7 rows ending today)
  const heatmap = useMemo(() => {
    const byDay = new Map();
    for (const a of filteredAttempts) {
      const k = toLocalDateKey(a.date);
      if (!k) continue;
      const cur = byDay.get(k) || { questions: 0, attempts: 0 };
      cur.questions += (Number(a.correct) || 0) + (Number(a.wrong) || 0);
      cur.attempts += 1;
      byDay.set(k, cur);
    }

    const totalWeeks = 16;
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    // Align columns Monday (0) .. Sunday (6)
    const todayDow = (today.getDay() + 6) % 7;
    const startDate = new Date(today);
    startDate.setDate(today.getDate() - todayDow - (totalWeeks - 1) * 7);

    const weeks = [];
    const monthLabels = [];
    let lastMonth = -1;

    for (let w = 0; w < totalWeeks; w++) {
      const days = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(startDate);
        cur.setDate(startDate.getDate() + w * 7 + d);
        const isFuture = cur.getTime() > today.getTime() + 3600000;
        const key = toLocalDateKey(cur);
        const rec = byDay.get(key) || { questions: 0, attempts: 0 };
        if (d === 0 && cur.getMonth() !== lastMonth) {
          lastMonth = cur.getMonth();
          monthLabels.push({
            weekIdx: w,
            label: cur.toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-US', { month: 'short' }),
          });
        }
        days.push({
          key,
          date: cur,
          isFuture,
          questions: rec.questions,
          attempts: rec.attempts,
          level: isFuture ? -1 : heatLevel(rec.questions),
        });
      }
      weeks.push(days);
    }
    return { weeks, monthLabels };
  }, [filteredAttempts, lang]);

  // Donut Chart geometry
  const donutTotal = kpis.totalCorrect + kpis.totalWrong + kpis.totalBlank;
  const donutR = 54;
  const donutCirc = 2 * Math.PI * donutR;
  const donutSegs = useMemo(() => {
    const items = [
      { id: 'correct', label: t('legendCorrect'), count: kpis.totalCorrect, color: isDark ? '#34A853' : '#1E8E3E' },
      { id: 'wrong', label: t('legendWrong'), count: kpis.totalWrong, color: isDark ? '#EA4335' : '#D93025' },
      { id: 'blank', label: t('blankAnswer'), count: kpis.totalBlank, color: isDark ? '#5F6368' : '#9AA0A6' },
    ];
    let offset = 0;
    return items.map((seg) => {
      const frac = donutTotal > 0 ? seg.count / donutTotal : 0;
      const len = frac * donutCirc;
      const out = { ...seg, pct: Math.round(frac * 100), len, startOffset: offset };
      offset += len;
      return out;
    });
  }, [kpis.totalCorrect, kpis.totalWrong, kpis.totalBlank, donutTotal, donutCirc, isDark, t]);

  const strokeHex = isDark ? '#4285F4' : '#1A73E8';
  const targetHex = isDark ? '#34A853' : '#1E8E3E';
  const gridHex = isDark ? '#2D2F33' : '#DADCE0';
  const axisHex = isDark ? '#9AA0A6' : '#5F6368';
  const cardHex = isDark ? '#1E1F22' : '#FFFFFF';
  const heatColors = isDark ? HEATMAP_DARK : HEATMAP_LIGHT;
  const targetPct = Math.max(0, Math.min(100, (targetScore / maxScore) * 100));
  const targetY = padT + (1 - targetPct / 100) * plotH;
  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  const commitTargetScore = () => {
    const n = Math.max(1, Math.min(maxScore, Math.round(Number(targetInput) || 50)));
    actions.setSettings({ targetScore: n });
    setEditingTarget(false);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Header with Back/Forward Nav + Subject & Date Range Filters */}
      <header className="space-y-3 px-8 pb-4 pt-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <NavButtons nav={nav} />
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <IconBarChart size={22} className={c.primaryText} />
                <h1 className={`text-2xl font-bold tracking-tight ${c.text}`}>{t('statistics')}</h1>
              </div>
              <p className={`mt-0.5 text-sm ${c.sub}`}>
                {t('statsSubtitle', { n: filteredAttempts.length })}
              </p>
            </div>
          </div>
          <TopControls />
        </div>

        {/* Filter Bar: Root Folder Pills + Date Range Segmented Control */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                playClick();
                setFolderFilter('all');
              }}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                folderFilter === 'all' ? c.primaryBtn : c.outlineBtn
              }`}
            >
              {t('allFolders')}
            </button>
            {rootFolders.map((rf) => {
              const active = folderFilter === rf.id;
              const col = rf.color || DEFAULT_FOLDER_COLOR;
              const icCol = getFolderIconColor(rf);
              return (
                <button
                  key={rf.id}
                  type="button"
                  onClick={() => {
                    playClick();
                    setFolderFilter(rf.id);
                  }}
                  style={
                    active
                      ? {
                          borderColor: col,
                          backgroundColor: hexToRgba(col, isDark ? 0.22 : 0.14),
                          color: isDark ? '#E8EAED' : '#202124',
                        }
                      : undefined
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                    active ? '' : c.outlineBtn
                  }`}
                >
                  <span style={{ color: icCol }} className="inline-flex">
                    <FolderIcon icon={rf.icon} size={13} />
                  </span>
                  <span className="max-w-[140px] truncate">{rf.name}</span>
                </button>
              );
            })}
          </div>

          <div className={`inline-flex items-center rounded-xl border p-0.5 ${c.border} ${c.card}`}>
            {[
              { id: '7d', label: t('range7d') },
              { id: '30d', label: t('range30d') },
              { id: 'all', label: t('rangeAll') },
            ].map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  playClick();
                  setDateRange(r.id);
                }}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                  dateRange === r.id ? c.primaryBtn : c.ghostBtn
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-8 pb-10">
        <div className="mx-auto max-w-5xl space-y-5">
          {/* Row 1: 4 Animated Count-Up KPI Cards */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiCard
              label={t('kpiSolved')}
              value={Math.round(animSolved)}
              tone={hasAttempts ? c.text : c.sub}
            />
            <KpiCard
              label={t('kpiAvgScore')}
              value={kpis.avgScore !== null ? fmt2(animAvg) : '—'}
              sub={kpis.avgScore !== null ? `/ ${kpis.maxScore}` : undefined}
              tone={hasAttempts ? c.primaryText : c.sub}
            />
            <KpiCard
              label={t('kpiAccuracy')}
              value={`${Math.round(animAcc)}%`}
              tone={
                !hasAttempts
                  ? c.sub
                  : kpis.accuracy >= 70
                    ? c.correctText
                    : kpis.accuracy >= 45
                      ? c.primaryText
                      : c.wrongText
              }
            />
            <KpiCard
              label={t('kpiStreak')}
              value={
                Math.round(animStreak) === 1
                  ? t('streakDays1')
                  : t('streakDays', { n: Math.round(animStreak) })
              }
              icon={kpis.streak > 0 ? <IconFlame size={18} className="text-[#F59E0B]" /> : null}
              tone={kpis.streak > 0 ? c.correctText : c.sub}
            />
          </div>

          {/* Row 2: Bento Grid — Score Trend (8 cols) + Answer Breakdown Donut (4 cols) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Score Trend Line/Area Chart */}
            <section className={`rounded-2xl border p-5 lg:col-span-8 ${c.card} ${c.border}`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className={`text-base font-semibold ${c.text}`}>{t('scoreTrend')}</h2>
                  <span className={`text-xs ${c.sub}`}>
                    {hasAttempts ? `· ${t('lastAttemptsLabel', { n: trend.length })}` : '· 0–100'}
                  </span>
                </div>

                {/* Inline Target Score pill / editor */}
                {editingTarget ? (
                  <div className="flex items-center gap-1.5">
                    <span className={`text-xs ${c.sub}`}>{t('targetScoreLabel')}:</span>
                    <input
                      autoFocus
                      type="number"
                      min="1"
                      max={maxScore}
                      value={targetInput}
                      onChange={(e) => setTargetInput(e.target.value)}
                      onBlur={commitTargetScore}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitTargetScore();
                        if (e.key === 'Escape') setEditingTarget(false);
                      }}
                      className={`w-16 rounded-lg border px-2 py-0.5 text-xs font-bold tabular-nums outline-none ${c.input}`}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      setEditingTarget(true);
                    }}
                    title={t('editTargetScoreHint')}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors hover:opacity-85 ${c.badgeFree}`}
                  >
                    <IconTarget size={11} />
                    <span>{t('targetScorePill', { score: targetScore })}</span>
                  </button>
                )}
              </div>

              <div className="relative">
                <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-56 w-full overflow-visible">
                  <defs>
                    <linearGradient id="scoreAreaGradV17" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={strokeHex} stopOpacity="0.28" />
                      <stop offset="100%" stopColor={strokeHex} stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {[0, 25, 50, 75, 100].map((v) => {
                    const y = padT + (1 - v / 100) * plotH;
                    return (
                      <g key={v}>
                        <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke={gridHex} strokeDasharray="3 4" />
                        <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill={axisHex}>
                          {Math.round((v / 100) * maxScore)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Target / Passing Score dashed reference line */}
                  <g>
                    <line
                      x1={padL}
                      y1={targetY}
                      x2={chartW - padR}
                      y2={targetY}
                      stroke={targetHex}
                      strokeWidth="1.4"
                      strokeDasharray="5 4"
                      strokeOpacity="0.8"
                    />
                    <rect
                      x={chartW - padR - 66}
                      y={Math.max(2, targetY - 18)}
                      width="66"
                      height="15"
                      rx="7.5"
                      fill={isDark ? '#132218' : '#E6F4EA'}
                      stroke={targetHex}
                      strokeWidth="0.8"
                      strokeOpacity="0.7"
                    />
                    <text
                      x={chartW - padR - 33}
                      y={Math.max(12.5, targetY - 7.5)}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fill={targetHex}
                    >
                      {t('targetScorePill', { score: targetScore })}
                    </text>
                  </g>

                  {!hasAttempts ? (
                    <line
                      x1={padL}
                      y1={baseLineY}
                      x2={chartW - padR}
                      y2={baseLineY}
                      stroke={strokeHex}
                      strokeOpacity="0.45"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  ) : (
                    <>
                      {areaPath && (
                        <path
                          d={areaPath}
                          fill="url(#scoreAreaGradV17)"
                          style={{
                            opacity: entered ? 1 : 0,
                            transition: 'opacity 700ms ease-out 220ms',
                          }}
                        />
                      )}
                      {linePath && (
                        <path
                          ref={lineRef}
                          d={linePath}
                          fill="none"
                          stroke={strokeHex}
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={
                            pathLen > 0
                              ? {
                                  strokeDasharray: pathLen,
                                  strokeDashoffset: entered ? 0 : pathLen,
                                  transition: 'stroke-dashoffset 820ms cubic-bezier(0.22, 1, 0.36, 1)',
                                }
                              : undefined
                          }
                        />
                      )}
                      {points.map((pt, i) => {
                        const active = hoveredIdx === i;
                        const label = tickLabels.get(i);
                        return (
                          <g key={pt.attempt.id || i}>
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={active ? 6 : 4}
                              fill={active ? strokeHex : cardHex}
                              stroke={strokeHex}
                              strokeWidth="2.5"
                              style={{
                                opacity: entered ? 1 : 0,
                                transformOrigin: `${pt.x}px ${pt.y}px`,
                                transform: entered ? 'scale(1)' : 'scale(0.3)',
                                transition: `opacity 300ms ease-out ${260 + i * 32}ms, transform 300ms ease-out ${260 + i * 32}ms`,
                              }}
                            />
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r="14"
                              fill="transparent"
                              className="cursor-pointer"
                              onMouseEnter={() => setHoveredIdx(i)}
                              onMouseLeave={() => setHoveredIdx(null)}
                            />
                            {label && (
                              <text x={pt.x} y={chartH - 8} textAnchor="middle" fontSize="10" fill={axisHex}>
                                {label}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </>
                  )}
                </svg>

                {!hasAttempts && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-4">
                    <div
                      className={`rounded-full border px-4 py-2 text-center text-xs font-medium backdrop-blur-sm ${
                        isDark
                          ? 'border-[#2D2F33] bg-[#131314CC] text-[#9AA0A6]'
                          : 'border-[#DADCE0] bg-[#FFFFFFD9] text-[#5F6368]'
                      }`}
                    >
                      {t('statsEmptyChartOverlay')}
                    </div>
                  </div>
                )}

                {hovered && (
                  <div
                    style={{
                      left: `${Math.max(8, Math.min(66, (hovered.x / chartW) * 100))}%`,
                    }}
                    className={`pointer-events-none absolute top-2 z-10 w-60 rounded-xl border px-3.5 py-2.5 text-xs shadow-xl ${c.menu}`}
                  >
                    <div className={`truncate font-semibold ${c.text}`}>{hovered.attempt.testName}</div>
                    <div className={`mt-0.5 ${c.sub}`}>{formatDateTime(hovered.attempt.date, lang)}</div>
                    <div className="mt-1.5 flex items-center justify-between tabular-nums">
                      <span className={`font-bold ${c.primaryText}`}>
                        {fmt2(hovered.attempt.score)} / {hovered.attempt.maxScore ?? 100}
                      </span>
                      <span className={c.sub}>
                        {t('netScore')}: <b className={c.text}>{fmt2(hovered.attempt.net)}</b>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* Animated Correct / Wrong / Blank Donut Chart */}
            <section className={`flex flex-col rounded-2xl border p-5 lg:col-span-4 ${c.card} ${c.border}`}>
              <h2 className={`mb-3 text-base font-semibold ${c.text}`}>{t('answerBreakdownTitle')}</h2>
              <div className="flex flex-1 flex-col items-center justify-center">
                <div className="relative flex h-36 w-36 items-center justify-center">
                  <svg viewBox="0 0 140 140" className="h-36 w-36 -rotate-90">
                    <circle
                      cx="70"
                      cy="70"
                      r={donutR}
                      fill="none"
                      stroke={isDark ? '#2D2F33' : '#E8EAED'}
                      strokeWidth="15"
                    />
                    {donutTotal > 0 &&
                      donutSegs.map((seg, idx) =>
                        seg.len > 0 ? (
                          <circle
                            key={seg.id}
                            cx="70"
                            cy="70"
                            r={donutR}
                            fill="none"
                            stroke={seg.color}
                            strokeWidth="15"
                            strokeLinecap="butt"
                            strokeDasharray={`${entered ? seg.len : 0} ${donutCirc}`}
                            strokeDashoffset={-seg.startOffset}
                            style={{
                              transition: `stroke-dasharray 760ms cubic-bezier(0.22, 1, 0.36, 1) ${idx * 90}ms`,
                            }}
                          />
                        ) : null
                      )}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className={`text-xl font-bold tabular-nums ${donutTotal > 0 ? c.text : c.sub}`}>
                      {donutTotal > 0 ? `${Math.round(animAcc)}%` : '0%'}
                    </span>
                    <span className={`text-[10px] font-medium ${c.sub}`}>{t('kpiAccuracy')}</span>
                  </div>
                </div>

                <div className="mt-4 w-full space-y-2">
                  {donutSegs.map((seg) => (
                    <div key={seg.id} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span style={{ backgroundColor: seg.color }} className="h-2.5 w-2.5 rounded-full" />
                        <span className={c.sub}>{seg.label}</span>
                      </div>
                      <span className={`font-semibold tabular-nums ${c.text}`}>
                        {seg.count} <span className={`font-normal ${c.sub}`}>({seg.pct}%)</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* Row 3: Strongest Subject & Needs Attention Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <SubjectHighlightCard
              kind="strongest"
              item={strongest}
              maxScore={maxScore}
              onPractice={onPracticeFolder}
            />
            <SubjectHighlightCard
              kind="weakest"
              item={weakest}
              maxScore={maxScore}
              onPractice={onPracticeFolder}
            />
          </div>

          {/* Row 4: GitHub-Style 16-Week Study Activity Heatmap */}
          <section className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className={`text-base font-semibold ${c.text}`}>{t('studyHeatmapTitle')}</h2>
                <p className={`text-xs ${c.sub}`}>{t('studyHeatmapSub')}</p>
              </div>
              <div className={`flex items-center gap-1.5 text-[11px] ${c.sub}`}>
                <span>{t('heatmapLess')}</span>
                {heatColors.map((hex, i) => (
                  <span
                    key={i}
                    style={{ backgroundColor: hex }}
                    className={`h-3 w-3 rounded-[3px] border ${isDark ? 'border-[#2D2F33]' : 'border-[#DADCE0]'}`}
                  />
                ))}
                <span>{t('heatmapMore')}</span>
              </div>
            </div>

            <div className="relative overflow-x-auto pb-1">
              <div className="inline-flex flex-col gap-1.5">
                {/* Month headers */}
                <div className="flex items-center pl-8 text-[10px]">
                  {heatmap.weeks.map((_, wIdx) => {
                    const m = heatmap.monthLabels.find((x) => x.weekIdx === wIdx);
                    return (
                      <div key={wIdx} className={`w-[18px] flex-none ${c.sub}`}>
                        {m ? m.label : ''}
                      </div>
                    );
                  })}
                </div>

                <div className="flex gap-1">
                  {/* Weekday labels */}
                  <div className={`flex w-7 flex-none flex-col justify-between py-0.5 text-[10px] ${c.sub}`}>
                    <span>{lang === 'tr' ? 'Pzt' : 'Mon'}</span>
                    <span>{lang === 'tr' ? 'Çar' : 'Wed'}</span>
                    <span>{lang === 'tr' ? 'Cum' : 'Fri'}</span>
                  </div>

                  {/* 16 weeks x 7 days */}
                  <div className="flex gap-[4px]">
                    {heatmap.weeks.map((week, wIdx) => (
                      <div key={wIdx} className="flex flex-col gap-[4px]">
                        {week.map((cell) => {
                          if (cell.isFuture) {
                            return <div key={cell.key} className="h-3.5 w-3.5 rounded-[3px] opacity-0" />;
                          }
                          return (
                            <div
                              key={cell.key}
                              onMouseEnter={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const parentRect = e.currentTarget.closest('.relative')?.getBoundingClientRect();
                                setHoveredCell({
                                  ...cell,
                                  x: parentRect ? rect.left - parentRect.left + 7 : 0,
                                  y: parentRect ? rect.top - parentRect.top : 0,
                                });
                              }}
                              onMouseLeave={() => setHoveredCell(null)}
                              style={{ backgroundColor: heatColors[cell.level] }}
                              className={`h-3.5 w-3.5 cursor-pointer rounded-[3px] border transition-transform hover:scale-125 ${
                                isDark ? 'border-[#2D2F3388]' : 'border-[#DADCE088]'
                              }`}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {hoveredCell && (
                <div
                  style={{
                    left: `${Math.max(8, hoveredCell.x - 95)}px`,
                    top: `${Math.max(0, hoveredCell.y - 38)}px`,
                  }}
                  className={`pointer-events-none absolute z-20 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[11px] font-medium shadow-lg ${c.menu} ${c.text}`}
                >
                  {formatDate(hoveredCell.date.toISOString(), lang)} ·{' '}
                  {t('heatmapTooltip', { q: hoveredCell.questions, a: hoveredCell.attempts })}
                </div>
              )}
            </div>
          </section>

          {/* Row 5: Animated Staggered Per-Folder / Subject Breakdown */}
          <section className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
            <h2 className={`mb-4 text-base font-semibold ${c.text}`}>{t('folderBreakdown')}</h2>
            <div className="space-y-4">
              {folderBreakdown.map((item, idx) => (
                <div key={item.id} className={item.placeholder ? 'opacity-50' : ''}>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="flex min-w-0 items-center gap-2">
                      <span style={{ color: item.iconColor || item.color }} className="flex flex-none">
                        <FolderIcon icon={item.icon} size={16} />
                      </span>
                      <span className={`truncate font-semibold ${c.text}`}>{item.name}</span>
                      <span className={`text-xs ${c.sub}`}>
                        ·{' '}
                        {item.attempts === 0
                          ? t('historyEmpty').replace(/\.$/, '')
                          : item.attempts === 1
                            ? t('attemptsCount1')
                            : t('attemptsCount', { n: item.attempts })}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs tabular-nums">
                      {item.attempts > 0 ? (
                        <>
                          <span className={c.sub}>
                            {t('kpiAccuracy')}: <b className={c.text}>{Math.round(item.acc)}%</b>
                          </span>
                          <span className={`font-bold ${c.text}`}>
                            {fmt2(item.avgScore)} <span className={`font-normal ${c.sub}`}>/ {kpis.maxScore}</span>
                          </span>
                        </>
                      ) : (
                        <span className={c.sub}>0%</span>
                      )}
                    </div>
                  </div>
                  <div className={`h-2.5 w-full overflow-hidden rounded-full ${c.track}`}>
                    <div
                      style={{
                        width:
                          entered && item.attempts > 0
                            ? `${Math.max(2, Math.min(100, item.avgPct))}%`
                            : '0%',
                        backgroundColor: item.color,
                        transition: `width 620ms cubic-bezier(0.22, 1, 0.36, 1) ${idx * 60}ms`,
                      }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Row 6: Recent Attempts Table */}
          <section className={`overflow-hidden rounded-2xl border ${c.card} ${c.border}`}>
            <div className={`border-b px-5 py-3.5 ${c.border}`}>
              <h2 className={`text-base font-semibold ${c.text}`}>{t('recentAttempts')}</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className={`border-b text-xs font-semibold uppercase tracking-wider ${c.border} ${c.sub}`}>
                    <th className="px-4 py-2.5">{t('colDate')}</th>
                    <th className="px-4 py-2.5">{t('colName')}</th>
                    <th className="hidden px-4 py-2.5 md:table-cell">{t('mode')}</th>
                    <th className="px-4 py-2.5">✓ / ✕ / –</th>
                    <th className="px-4 py-2.5">{t('netScore')}</th>
                    <th className="px-4 py-2.5 text-right">{t('colScore')}</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${c.divide}`}>
                  {recent.length === 0 ? (
                    <tr>
                      <td colSpan={6} className={`px-4 py-8 text-center text-xs ${c.sub}`}>
                        {t('statsNoAttemptsRow')}
                      </td>
                    </tr>
                  ) : (
                    recent.map((a) => {
                      const max = a.maxScore ?? 100;
                      const ratio = max > 0 ? a.score / max : 0;
                      const scoreCls = ratio >= 0.7 ? c.correctText : ratio >= 0.4 ? c.primaryText : c.wrongText;
                      return (
                        <tr key={a.id} className={c.cardHover}>
                          <td className={`whitespace-nowrap px-4 py-2.5 text-xs ${c.sub}`}>
                            {formatDate(a.date, lang)}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`font-medium ${c.text}`}>{a.testName}</span>
                              <span
                                style={{
                                  borderColor: hexToRgba(a.rootFolderColor, 0.45),
                                  backgroundColor: hexToRgba(a.rootFolderColor, 0.12),
                                  color: a.rootFolderIconColor || a.rootFolderColor,
                                }}
                                className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                              >
                                <FolderIcon icon={a.rootFolderIcon} size={10} />
                                {a.rootFolderName}
                              </span>
                            </div>
                          </td>
                          <td className={`hidden px-4 py-2.5 text-xs md:table-cell ${c.sub}`}>
                            {a.mode === 'exam' ? t('examMode') : t('studyMode')}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-xs tabular-nums">
                            <span className={c.correctText}>✓{a.correct}</span>{' '}
                            <span className={c.wrongText}>✕{a.wrong}</span>{' '}
                            <span className={c.sub}>–{a.blank}</span>
                          </td>
                          <td className={`whitespace-nowrap px-4 py-2.5 text-xs font-semibold tabular-nums ${c.text}`}>
                            {fmt2(a.net)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                            <span className={`font-bold ${scoreCls}`}>{fmt2(a.score)}</span>
                            <span className={`ml-1 text-xs ${c.sub}`}>/ {max}</span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ label, value, sub, icon, tone }) {
  const { c } = useApp();
  return (
    <div className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
      <div className={`text-xs font-semibold uppercase tracking-wider ${c.sub}`}>{label}</div>
      <div className="mt-2 flex items-baseline gap-1.5">
        {icon && <span className="self-center">{icon}</span>}
        <span className={`text-3xl font-bold tabular-nums ${tone}`}>{value}</span>
        {sub && <span className={`text-xs font-medium ${c.sub}`}>{sub}</span>}
      </div>
    </div>
  );
}

function SubjectHighlightCard({ kind, item, maxScore, onPractice }) {
  const { c, t, themeName } = useApp();
  const isStrong = kind === 'strongest';
  const isDark = themeName === 'dark';
  const accentHex = isStrong ? (isDark ? '#34A853' : '#1E8E3E') : isDark ? '#F59E0B' : '#B06000';

  return (
    <div
      style={item ? { borderColor: hexToRgba(accentHex, 0.4) } : undefined}
      className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${c.card} ${c.border}`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <div
          style={{
            backgroundColor: hexToRgba(accentHex, isDark ? 0.16 : 0.12),
            color: accentHex,
          }}
          className="flex h-10 w-10 flex-none items-center justify-center rounded-xl"
        >
          {isStrong ? <IconTrophy size={19} /> : <IconTarget size={19} />}
        </div>
        <div className="min-w-0">
          <div className={`text-[11px] font-semibold uppercase tracking-wider ${c.sub}`}>
            {isStrong ? t('strongestSubject') : t('needsAttentionSubject')}
          </div>
          {item ? (
            <>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span style={{ color: item.iconColor || item.color }} className="flex flex-none">
                  <FolderIcon icon={item.icon} size={15} />
                </span>
                <span className={`truncate text-sm font-bold ${c.text}`}>{item.name}</span>
              </div>
              <div className={`mt-0.5 text-xs tabular-nums ${c.sub}`}>
                {fmt2(item.avgScore)} / {maxScore} · {t('kpiAccuracy')}: <b className={c.text}>{Math.round(item.acc)}%</b>
              </div>
            </>
          ) : (
            <div className={`mt-1 text-xs ${c.sub}`}>{t('subjectHighlightEmpty')}</div>
          )}
        </div>
      </div>

      {item && item.isRealFolder && (
        <Btn
          kind="outline"
          className="flex-none !px-3 !py-1.5 text-xs"
          onClick={() => onPractice?.(item.id)}
        >
          <IconPlay size={11} /> {t('practiceSubject')}
        </Btn>
      )}
    </div>
  );
}
