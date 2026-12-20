import { useMemo, useState } from 'react';
import { useApp } from '../i18n';
import { TopControls } from '../components/ui';
import { IconBarChart, IconFolder } from '../components/Icons';
import { DEFAULT_FOLDER_COLOR, fmt2, formatDate, getFolderAncestors } from '../utils';

function toLocalDayKey(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function computeStudyStreak(attempts) {
  const daySet = new Set();
  for (const a of attempts) {
    const k = toLocalDayKey(a.date);
    if (k) daySet.add(k);
  }
  if (!daySet.size) return 0;

  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);
  let todayKey = toLocalDayKey(cursor.toISOString());
  if (!daySet.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
    todayKey = toLocalDayKey(cursor.toISOString());
    if (!daySet.has(todayKey)) return 0;
  }

  let streak = 0;
  while (daySet.has(toLocalDayKey(cursor.toISOString()))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function StatisticsView() {
  const { db, c, t, lang, themeName, scoring } = useApp();
  const isDark = themeName === 'dark';
  const [hoveredIdx, setHoveredIdx] = useState(null);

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
      });
    }
    return list.sort((a, b) => new Date(a.date || 0).getTime() - new Date(b.date || 0).getTime());
  }, [db.tests, db.folders, db.mixAttempts, t, isDark]);

  const hasAttempts = allAttempts.length > 0;

  const kpis = useMemo(() => {
    let solved = 0;
    let totalCorrect = 0;
    let totalWrong = 0;
    let pctSum = 0;
    for (const a of allAttempts) {
      const cor = Number(a.correct) || 0;
      const wrg = Number(a.wrong) || 0;
      solved += cor + wrg;
      totalCorrect += cor;
      totalWrong += wrg;
      const max = Number(a.maxScore) > 0 ? Number(a.maxScore) : 100;
      pctSum += (Number(a.score) || 0) / max;
    }
    const maxScore = scoring.maxScore || 100;
    const avgScore = allAttempts.length ? (pctSum / allAttempts.length) * maxScore : null;
    const accuracy = totalCorrect + totalWrong > 0 ? (totalCorrect / (totalCorrect + totalWrong)) * 100 : 0;
    const streak = computeStudyStreak(allAttempts);
    return { solved, avgScore, accuracy, streak, maxScore };
  }, [allAttempts, scoring.maxScore]);

  // Always populate folder breakdown: real attempt stats + user's existing root folders at 0%, or 3 muted placeholders
  const folderBreakdown = useMemo(() => {
    const map = new Map();
    const rootFolders = (db.folders || []).filter((f) => !f.parentId);
    for (const rf of rootFolders) {
      map.set(rf.id, {
        id: rf.id,
        name: rf.name,
        color: rf.color || DEFAULT_FOLDER_COLOR,
        attempts: 0,
        pctSum: 0,
        correct: 0,
        wrong: 0,
        placeholder: false,
      });
    }
    for (const a of allAttempts) {
      const key = a.rootFolderId;
      const prev = map.get(key) || {
        id: key,
        name: a.rootFolderName,
        color: a.rootFolderColor || DEFAULT_FOLDER_COLOR,
        attempts: 0,
        pctSum: 0,
        correct: 0,
        wrong: 0,
        placeholder: false,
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
        const avgScore = (avgPct / 100) * (scoring.maxScore || 100);
        const acc = item.correct + item.wrong > 0 ? (item.correct / (item.correct + item.wrong)) * 100 : 0;
        return { ...item, avgPct, avgScore, acc };
      })
      .sort((a, b) => b.attempts - a.attempts || b.avgPct - a.avgPct || a.name.localeCompare(b.name));

    if (list.length > 0) return list;

    // 3 muted placeholder bars when the user has neither folders nor attempts yet
    const mutedHex = isDark ? '#3C4043' : '#DADCE0';
    return [1, 2, 3].map((n) => ({
      id: `placeholder-${n}`,
      name: `${t('typeFolder')} ${n}`,
      color: mutedHex,
      attempts: 0,
      avgPct: 0,
      avgScore: 0,
      acc: 0,
      placeholder: true,
    }));
  }, [db.folders, allAttempts, scoring.maxScore, isDark, t]);

  const trend = useMemo(() => allAttempts.slice(-18), [allAttempts]);
  const recent = useMemo(() => [...allAttempts].reverse().slice(0, 10), [allAttempts]);

  // SVG Chart Geometry
  const chartW = 720;
  const chartH = 210;
  const padL = 38;
  const padR = 18;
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

  const strokeHex = isDark ? '#4285F4' : '#1A73E8';
  const gridHex = isDark ? '#2D2F33' : '#DADCE0';
  const axisHex = isDark ? '#9AA0A6' : '#5F6368';
  const cardHex = isDark ? '#1E1F22' : '#FFFFFF';
  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-start justify-between gap-4 px-8 pb-4 pt-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <IconBarChart size={22} className={c.primaryText} />
            <h1 className={`text-2xl font-bold tracking-tight ${c.text}`}>{t('statistics')}</h1>
          </div>
          <p className={`mt-0.5 text-sm ${c.sub}`}>
            {t('statsSubtitle', { n: allAttempts.length })}
          </p>
        </div>
        <TopControls />
      </header>

      <div className="flex-1 overflow-y-auto px-8 pb-10">
        <div className="mx-auto max-w-5xl space-y-6">
          {/* Top 4 KPI Cards — always rendered cleanly */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiCard label={t('kpiSolved')} value={kpis.solved} tone={hasAttempts ? c.text : c.sub} />
            <KpiCard
              label={t('kpiAvgScore')}
              value={kpis.avgScore !== null ? fmt2(kpis.avgScore) : '—'}
              sub={kpis.avgScore !== null ? `/ ${kpis.maxScore}` : undefined}
              tone={hasAttempts ? c.primaryText : c.sub}
            />
            <KpiCard
              label={t('kpiAccuracy')}
              value={`${Math.round(kpis.accuracy)}%`}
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
              value={kpis.streak === 1 ? t('streakDays1') : t('streakDays', { n: kpis.streak })}
              tone={kpis.streak > 0 ? c.correctText : c.sub}
            />
          </div>

          {/* Score Trend Line/Area Chart — always renders axes, dashed gridlines & empty overlay pill */}
          <section className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className={`text-base font-semibold ${c.text}`}>{t('scoreTrend')}</h2>
              <span className={`text-xs ${c.sub}`}>
                {hasAttempts ? t('lastAttemptsLabel', { n: trend.length }) : '0–100'}
              </span>
            </div>

            <div className="relative">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="h-52 w-full overflow-visible">
                <defs>
                  <linearGradient id="scoreAreaGrad" x1="0" y1="0" x2="0" y2="1">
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
                        {v}
                      </text>
                    </g>
                  );
                })}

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
                    {areaPath && <path d={areaPath} fill="url(#scoreAreaGrad)" />}
                    {linePath && (
                      <path
                        d={linePath}
                        fill="none"
                        stroke={strokeHex}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {points.map((pt, i) => {
                      const active = hoveredIdx === i;
                      return (
                        <g key={pt.attempt.id || i}>
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={active ? 6 : 4}
                            fill={active ? strokeHex : cardHex}
                            stroke={strokeHex}
                            strokeWidth="2.5"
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
                          {(i === 0 || i === points.length - 1 || points.length <= 8 || i % Math.ceil(points.length / 6) === 0) && (
                            <text x={pt.x} y={chartH - 8} textAnchor="middle" fontSize="10" fill={axisHex}>
                              {formatDate(pt.attempt.date, lang).replace(/\s+20\d{2}$/, '')}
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
                    left: `${Math.max(12, Math.min(72, (hovered.x / chartW) * 100))}%`,
                  }}
                  className={`pointer-events-none absolute top-2 z-10 w-56 rounded-xl border px-3.5 py-2.5 text-xs shadow-xl ${c.menu}`}
                >
                  <div className={`truncate font-semibold ${c.text}`}>{hovered.attempt.testName}</div>
                  <div className={`mt-0.5 ${c.sub}`}>{formatDate(hovered.attempt.date, lang)}</div>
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

          {/* Per-Folder / Subject Breakdown — always rendered */}
          <section className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
            <h2 className={`mb-4 text-base font-semibold ${c.text}`}>{t('folderBreakdown')}</h2>
            <div className="space-y-4">
              {folderBreakdown.map((item) => (
                <div key={item.id} className={item.placeholder ? 'opacity-50' : ''}>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="flex min-w-0 items-center gap-2">
                      <span style={{ color: item.color }} className="flex flex-none">
                        <IconFolder size={16} />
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
                        width: item.attempts > 0 ? `${Math.max(2, Math.min(100, item.avgPct))}%` : '0%',
                        backgroundColor: item.color,
                      }}
                      className="h-full rounded-full transition-all duration-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Recent Attempts Table — always renders full column headers */}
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
                                  borderColor: `${a.rootFolderColor}66`,
                                  backgroundColor: `${a.rootFolderColor}18`,
                                  color: a.rootFolderColor,
                                }}
                                className="rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                              >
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

function KpiCard({ label, value, sub, tone }) {
  const { c } = useApp();
  return (
    <div className={`rounded-2xl border p-5 ${c.card} ${c.border}`}>
      <div className={`text-xs font-semibold uppercase tracking-wider ${c.sub}`}>{label}</div>
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className={`text-3xl font-bold tabular-nums ${tone}`}>{value}</span>
        {sub && <span className={`text-xs font-medium ${c.sub}`}>{sub}</span>}
      </div>
    </div>
  );
}
