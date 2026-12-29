/**
 * University Course Grade Calculator, GPA (DNO / GNO) Engine & Starter Program Templates.
 * Pure JS module (zero DOM dependencies) for full unit-testability.
 */

export const DEFAULT_GRADE_SCALE = [
  { letter: 'AA', minScore: 84, points: 4.0 },
  { letter: 'AB', minScore: 77, points: 3.7 },
  { letter: 'BA', minScore: 71, points: 3.3 },
  { letter: 'BB', minScore: 66, points: 3.0 },
  { letter: 'BC', minScore: 61, points: 2.7 },
  { letter: 'CB', minScore: 56, points: 2.3 },
  { letter: 'CC', minScore: 50, points: 2.0 },
  { letter: 'CD', minScore: 46, points: 1.7 },
  { letter: 'DC', minScore: 40, points: 1.3 },
  { letter: 'DD', minScore: 33, points: 1.0 },
  { letter: 'FF', minScore: 0, points: 0.0 },
];

export const ALL_LETTERS = DEFAULT_GRADE_SCALE.map((g) => g.letter);

/** Explicit HEX badges per letter grade for both Dark and Light themes (no CSS variables). */
export function getLetterColors(letter, isDark = true) {
  const L = String(letter || '').toUpperCase();
  if (['AA', 'AB', 'BA', 'BB'].includes(L)) {
    return isDark
      ? { text: '#34A853', bg: '#132218', border: '#1F4D2E' }
      : { text: '#1E8E3E', bg: '#E6F4EA', border: '#B7DFC4' };
  }
  if (['BC', 'CB', 'CC'].includes(L)) {
    return isDark
      ? { text: '#60A5FA', bg: '#14233B', border: '#243B5E' }
      : { text: '#1A73E8', bg: '#E8F0FE', border: '#AECBFA' };
  }
  if (['CD', 'DC', 'DD'].includes(L)) {
    return isDark
      ? { text: '#F59E0B', bg: '#2A2310', border: '#6B4F12' }
      : { text: '#B45309', bg: '#FEF3C7', border: '#FCD34D' };
  }
  if (L === 'FF') {
    return isDark
      ? { text: '#EA4335', bg: '#261517', border: '#5B2326' }
      : { text: '#D93025', bg: '#FCE8E6', border: '#F5C2BE' };
  }
  return isDark
    ? { text: '#9AA0A6', bg: '#26282C', border: '#2D2F33' }
    : { text: '#5F6368', bg: '#F1F3F4', border: '#DADCE0' };
}

export function normalizeGradeScale(scale) {
  if (!Array.isArray(scale) || !scale.length) return DEFAULT_GRADE_SCALE.map((x) => ({ ...x }));
  return scale
    .filter((x) => x && typeof x.letter === 'string' && x.letter.trim())
    .map((x) => {
      const rawPts = x.points !== undefined ? x.points : x.gpa;
      return {
        letter: x.letter.trim().toUpperCase(),
        minScore: Math.max(0, Math.min(100, Number(x.minScore) || 0)),
        points: Math.max(0, Math.min(4, Number(rawPts) || 0)),
      };
    })
    .sort((a, b) => b.minScore - a.minScore);
}

export function resolveLetterGrade(numericScore, gradeScale = DEFAULT_GRADE_SCALE) {
  const scale = normalizeGradeScale(gradeScale);
  const val = Math.max(0, Math.min(100, Number(numericScore) || 0));
  for (const row of scale) {
    if (val >= row.minScore) return row;
  }
  return scale[scale.length - 1] || { letter: 'FF', minScore: 0, points: 0 };
}

export function findScaleByLetter(letter, gradeScale = DEFAULT_GRADE_SCALE) {
  const scale = normalizeGradeScale(gradeScale);
  const L = String(letter || '').trim().toUpperCase();
  return scale.find((r) => r.letter === L) || null;
}

const parseOptScore = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
};

/**
 * Computes a course's weighted numeric grade, letter grade, 4.0 points, weight validation,
 * and live "What do I need on the Final?" targets.
 */
export function computeCourseResult(
  course,
  gradeScale = DEFAULT_GRADE_SCALE,
  defaultMidtermWeight = 30,
  defaultFinalWeight = 70
) {
  const scale = normalizeGradeScale(gradeScale);
  const mw = Number.isFinite(Number(course?.midtermWeight)) ? Number(course.midtermWeight) : Number(defaultMidtermWeight) || 30;
  const fw = Number.isFinite(Number(course?.finalWeight)) ? Number(course.finalWeight) : Number(defaultFinalWeight) || 70;
  const extras = Array.isArray(course?.extraComponents) ? course.extraComponents : [];
  const extraWeightSum = extras.reduce((s, x) => s + (Number(x?.weight) || 0), 0);
  const weightSum = Math.round((mw + fw + extraWeightSum) * 100) / 100;
  const weightValid = Math.abs(weightSum - 100) < 0.01;

  const midterm = parseOptScore(course?.midterm);
  const rawFinal = parseOptScore(course?.final);
  const resit = parseOptScore(course?.resit);
  const summer = parseOptScore(course?.summerSchool);

  // Replacement exam priority: Summer School -> Resit (Bütünleme) -> Final
  // Note: If summerSchoolFull is set (AÖF Yaz Okulu 100% tek sınav), summer score IS the final numeric score!
  const summerFull = !!course?.summerSchoolFull && summer !== null;
  const effectiveFinal = summer !== null ? summer : resit !== null ? resit : rawFinal;
  const finalSource = summer !== null ? 'summer' : resit !== null ? 'resit' : rawFinal !== null ? 'final' : null;

  let extraWeighted = 0;
  let allExtrasFilled = true;
  for (const ex of extras) {
    const w = Number(ex?.weight) || 0;
    const sc = parseOptScore(ex?.score);
    if (w > 0 && sc === null) allExtrasFilled = false;
    if (sc !== null) extraWeighted += (sc * w) / 100;
  }

  let numericScore = null;
  if (summerFull) {
    numericScore = Math.round(summer * 100) / 100;
  } else if (midterm !== null && effectiveFinal !== null && allExtrasFilled && weightValid) {
    const total = (midterm * mw) / 100 + (effectiveFinal * fw) / 100 + extraWeighted;
    numericScore = Math.round(Math.max(0, Math.min(100, total)) * 100) / 100;
  } else if (mw === 0 && effectiveFinal !== null && allExtrasFilled && weightValid) {
    const total = (effectiveFinal * fw) / 100 + extraWeighted;
    numericScore = Math.round(Math.max(0, Math.min(100, total)) * 100) / 100;
  }

  const manualRow = course?.manualLetterGrade ? findScaleByLetter(course.manualLetterGrade, scale) : null;
  const autoRow = numericScore !== null ? resolveLetterGrade(numericScore, scale) : null;
  const effectiveRow = manualRow || autoRow;
  const isOverride = !!manualRow;
  const isGraded = !!effectiveRow;

  const letter = effectiveRow ? effectiveRow.letter : null;
  const points = effectiveRow ? effectiveRow.points : null;
  const isFailed = letter === 'FF';
  const isConditional = ['CD', 'DC', 'DD'].includes(letter);
  const isPassed = isGraded && !isFailed;

  // Live "What Final score do I need?" targets when midterm is entered and final is still empty
  let neededTargets = [];
  if (midterm !== null && effectiveFinal === null && fw > 0 && weightValid) {
    const base = (midterm * mw) / 100 + extraWeighted;
    const pickLetters = ['CC', 'BB', 'AA'];
    neededTargets = pickLetters
      .map((L) => findScaleByLetter(L, scale))
      .filter(Boolean)
      .map((row) => {
        const rawNeeded = ((row.minScore - base) * 100) / fw;
        const needed = Math.ceil(rawNeeded * 10) / 10;
        return {
          letter: row.letter,
          minScore: row.minScore,
          needed: Math.max(0, needed),
          alreadyMet: rawNeeded <= 0,
          impossible: rawNeeded > 100,
        };
      });
  }

  // Effective display status
  let effectiveStatus = course?.status || 'active';
  if (isGraded) {
    effectiveStatus = isFailed ? 'failed' : 'completed';
  }

  return {
    midterm,
    rawFinal,
    resit,
    summer,
    effectiveFinal,
    finalSource,
    midtermWeight: mw,
    finalWeight: fw,
    weightSum,
    weightValid,
    numericScore,
    letter,
    points,
    isOverride,
    isGraded,
    isPassed,
    isConditional,
    isFailed,
    neededTargets,
    effectiveStatus,
  };
}

/**
 * Computes full academic GPA summary (GNO/4.00, 100-point weighted avg, completed AKTS,
 * per-term DNO + cumulative GNO progression, AA–FF letter grade distribution, and status counts).
 * Repeated courses (`isRepeatedFromId`) supersede the older course once the repeat is graded.
 */
export function computeAcademicSummary(
  courses = [],
  gradeScale = DEFAULT_GRADE_SCALE,
  defaultMidtermWeight = 30,
  defaultFinalWeight = 70,
  targetCredits = 120
) {
  const scale = normalizeGradeScale(gradeScale);
  const resultsById = new Map();
  for (const crs of courses || []) {
    resultsById.set(crs.id, computeCourseResult(crs, scale, defaultMidtermWeight, defaultFinalWeight));
  }

  // Identify older courses superseded by a graded repeat attempt
  const supersededIds = new Set();
  for (const crs of courses || []) {
    if (crs.isRepeatedFromId) {
      const res = resultsById.get(crs.id);
      if (res?.isGraded) supersededIds.add(crs.isRepeatedFromId);
    }
  }

  let totalWeightedPoints = 0;
  let totalGpaCredits = 0;
  let totalWeighted100 = 0;
  let total100Credits = 0;
  let completedCredits = 0;

  const counts = {
    passed: 0,
    conditional: 0,
    failed: 0,
    active: 0,
    planned: 0,
    total: (courses || []).length,
  };

  const letterCounts = {};
  for (const row of scale) letterCounts[row.letter] = 0;

  const termBuckets = new Map();

  for (const crs of courses || []) {
    const res = resultsById.get(crs.id);
    const credits = Math.max(0, Number(crs.credits) || 0);
    const isSuperseded = supersededIds.has(crs.id);

    const tIdx = Number(crs.termIndex) || 1;
    const tKey = `${tIdx}::${crs.termLabel || ''}`;
    if (!termBuckets.has(tKey)) {
      termBuckets.set(tKey, {
        termKey: tKey,
        termIndex: tIdx,
        termLabel: crs.termLabel || `${tIdx}. Dönem`,
        courses: [],
        weightedPoints: 0,
        gpaCredits: 0,
        totalCredits: 0,
        passedCredits: 0,
      });
    }
    const bucket = termBuckets.get(tKey);
    bucket.courses.push({ course: crs, result: res, isSuperseded });
    bucket.totalCredits += credits;

    // Exclude planned or superseded courses from cumulative GPA & letter distribution
    if (crs.status === 'planned' && !res.isGraded) {
      counts.planned++;
      continue;
    }

    if (res.isGraded) {
      if (credits > 0) {
        bucket.weightedPoints += res.points * credits;
        bucket.gpaCredits += credits;
        if (!res.isFailed) bucket.passedCredits += credits;
      }

      if (!isSuperseded) {
        if (credits > 0) {
          totalWeightedPoints += res.points * credits;
          totalGpaCredits += credits;
          if (res.numericScore !== null) {
            totalWeighted100 += res.numericScore * credits;
            total100Credits += credits;
          }
          if (!res.isFailed) completedCredits += credits;
        }
        if (res.letter in letterCounts) letterCounts[res.letter]++;
        if (res.isFailed) counts.failed++;
        else if (res.isConditional) {
          counts.passed++;
          counts.conditional++;
        } else counts.passed++;
      }
    } else {
      counts.active++;
    }
  }

  // Sort terms chronologically & compute per-term DNO + cumulative GNO progression
  const sortedTerms = [...termBuckets.values()].sort(
    (a, b) => a.termIndex - b.termIndex || a.termLabel.localeCompare(b.termLabel)
  );

  let runningPts = 0;
  let runningCreds = 0;
  const terms = sortedTerms.map((tb) => {
    const termGpa = tb.gpaCredits > 0 ? Math.round((tb.weightedPoints / tb.gpaCredits) * 100) / 100 : null;
    if (tb.gpaCredits > 0) {
      runningPts += tb.weightedPoints;
      runningCreds += tb.gpaCredits;
    }
    const cumulativeGpa = runningCreds > 0 ? Math.round((runningPts / runningCreds) * 100) / 100 : null;
    return {
      termKey: tb.termKey,
      termIndex: tb.termIndex,
      termLabel: tb.termLabel,
      courses: tb.courses,
      termGpa,
      cumulativeGpa,
      termCredits: tb.totalCredits,
      gpaCredits: tb.gpaCredits,
      passedCredits: tb.passedCredits,
    };
  });

  const gpa = totalGpaCredits > 0 ? Math.round((totalWeightedPoints / totalGpaCredits) * 100) / 100 : null;
  const avg100 = total100Credits > 0 ? Math.round((totalWeighted100 / total100Credits) * 100) / 100 : null;

  const letterDistribution = scale.map((row) => ({
    letter: row.letter,
    points: row.points,
    count: letterCounts[row.letter] || 0,
  }));

  return {
    gpa,
    avg100,
    completedCredits,
    gpaCredits: totalGpaCredits,
    targetCredits: Math.max(1, Number(targetCredits) || 120),
    counts,
    terms,
    letterDistribution,
    resultsById,
    supersededIds,
  };
}

/**
 * Editable reference starter program templates (users can check/uncheck, rename, edit AKTS, or add rows).
 */
export const PROGRAM_TEMPLATES = [
  {
    id: 'web-design-2y',
    nameTr: 'Web Tasarımı ve Kodlama (Önlisans — 4 Dönem)',
    nameEn: 'Web Design & Coding (Associate — 4 Terms)',
    descTr: 'Örnek 4 dönemlik AÖF önlisans müfredat şablonu — aktarmadan önce tüm dersleri düzenleyebilirsin.',
    descEn: 'Editable 4-term associate reference template — customize any course or credit before importing.',
    targetCredits: 120,
    courses: [
      // 1. Dönem (Güz)
      { code: 'TAR201U', name: 'Atatürk İlkeleri ve İnkılap Tarihi I', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 2, icon: 'landmark', color: '#EA4335' },
      { code: 'TUR201U', name: 'Türk Dili I', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 2, icon: 'scroll-text', color: '#F59E0B' },
      { code: 'ING101U', name: 'İngilizce I', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 3, icon: 'languages', color: '#06B6D4' },
      { code: 'BİL101U', name: 'Temel Bilgi Teknolojileri I', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 5, icon: 'cpu', color: '#4285F4' },
      { code: 'WEB101U', name: 'Web Tabanlı Kodlama', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 6, icon: 'code-2', color: '#34A853' },
      { code: 'WEB103U', name: 'Grafik ve Animasyon Tabanlı Web Tasarımı', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 6, icon: 'pen-tool', color: '#A855F7' },
      { code: 'WEB105U', name: 'İnternet ve Web Programlama', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 6, icon: 'globe', color: '#6366F1' },
      // 2. Dönem (Bahar)
      { code: 'TAR202U', name: 'Atatürk İlkeleri ve İnkılap Tarihi II', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 2, icon: 'landmark', color: '#EA4335' },
      { code: 'TUR202U', name: 'Türk Dili II', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 2, icon: 'scroll-text', color: '#F59E0B' },
      { code: 'ING102U', name: 'İngilizce II', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 3, icon: 'languages', color: '#06B6D4' },
      { code: 'WEB102U', name: 'İleri Web Tasarımı', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 6, icon: 'layers', color: '#4285F4' },
      { code: 'WEB104U', name: 'Açık Kaynak Kodlu Yazılımlar', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 6, icon: 'terminal', color: '#34A853' },
      { code: 'WEB106U', name: 'Kullanıcı Deneyimi Tasarımı', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 5, icon: 'pen-tool', color: '#EC4899' },
      { code: 'WEB108U', name: 'Görsel Web Tasarımı', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 6, icon: 'layers', color: '#A855F7' },
      // 3. Dönem (Güz)
      { code: 'WEB201U', name: 'İçerik Yönetim Sistemleri', termIndex: 3, termLabel: '3. Dönem — Güz', credits: 6, icon: 'layers', color: '#4285F4' },
      { code: 'WEB203U', name: 'Web Arayüz Programlama', termIndex: 3, termLabel: '3. Dönem — Güz', credits: 6, icon: 'code-2', color: '#34A853' },
      { code: 'WEB205U', name: 'Web Projesi Yönetimi', termIndex: 3, termLabel: '3. Dönem — Güz', credits: 6, icon: 'briefcase', color: '#F59E0B' },
      { code: 'WEB207U', name: 'Veri Tabanı Sistemleri', termIndex: 3, termLabel: '3. Dönem — Güz', credits: 6, icon: 'cpu', color: '#06B6D4' },
      { code: 'WEB209U', name: 'Sunucu İşletim Sistemleri', termIndex: 3, termLabel: '3. Dönem — Güz', credits: 6, icon: 'terminal', color: '#6366F1' },
      // 4. Dönem (Bahar)
      { code: 'WEB202U', name: 'Mobil Web Uygulamaları', termIndex: 4, termLabel: '4. Dönem — Bahar', credits: 6, icon: 'globe', color: '#14B8A6' },
      { code: 'WEB204U', name: 'İleri Ağ Programlama', termIndex: 4, termLabel: '4. Dönem — Bahar', credits: 6, icon: 'shield', color: '#EA4335' },
      { code: 'WEB206U', name: 'E-Ticaret Uygulamaları', termIndex: 4, termLabel: '4. Dönem — Bahar', credits: 6, icon: 'briefcase', color: '#F59E0B' },
      { code: 'WEB208U', name: 'Bilişim Hukuku ve Etiği', termIndex: 4, termLabel: '4. Dönem — Bahar', credits: 6, icon: 'scale', color: '#A855F7' },
      { code: 'WEB210U', name: 'İleri Sunucu Programlama', termIndex: 4, termLabel: '4. Dönem — Bahar', credits: 6, icon: 'code-2', color: '#4285F4' },
    ],
  },
  {
    id: 'business-sample',
    nameTr: 'İşletme (Örnek Şablon — 4 Dönem)',
    nameEn: 'Business Administration (Sample — 4 Terms)',
    descTr: 'Temel işletme, iktisat, muhasebe ve hukuk derslerini içeren düzenlenebilir başlangıç şablonu.',
    descEn: 'Editable business starter template covering management, economics, accounting, and law.',
    targetCredits: 240,
    courses: [
      { code: 'ISL101U', name: 'Genel İşletme', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 5, icon: 'briefcase', color: '#4285F4' },
      { code: 'IKT101U', name: 'İktisada Giriş I', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 5, icon: 'bar-chart-3', color: '#34A853' },
      { code: 'MUH101U', name: 'Genel Muhasebe I', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 6, icon: 'calculator', color: '#F59E0B' },
      { code: 'HUK101U', name: 'Hukukun Temel Kavramları', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 5, icon: 'scale', color: '#A855F7' },
      { code: 'MAT101U', name: 'Genel Matematik', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 5, icon: 'calculator', color: '#06B6D4' },
      { code: 'ISL102U', name: 'Yönetim ve Organizasyon', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 5, icon: 'briefcase', color: '#4285F4' },
      { code: 'IKT102U', name: 'İktisada Giriş II', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 5, icon: 'bar-chart-3', color: '#34A853' },
      { code: 'MUH102U', name: 'Genel Muhasebe II', termIndex: 2, termLabel: '2. Dönem — Bahar', credits: 6, icon: 'calculator', color: '#F59E0B' },
      { code: 'PAZ201U', name: 'Pazarlama İlkeleri', termIndex: 3, termLabel: '3. Dönem — Güz', credits: 6, icon: 'globe', color: '#EC4899' },
      { code: 'FIN201U', name: 'Finansal Yönetim I', termIndex: 3, termLabel: '3. Dönem — Güz', credits: 6, icon: 'bar-chart-3', color: '#14B8A6' },
      { code: 'IST201U', name: 'İstatistik I', termIndex: 3, termLabel: '3. Dönem — Güz', credits: 5, icon: 'calculator', color: '#6366F1' },
      { code: 'FIN202U', name: 'Finansal Yönetim II', termIndex: 4, termLabel: '4. Dönem — Bahar', credits: 6, icon: 'bar-chart-3', color: '#14B8A6' },
    ],
  },
  {
    id: 'blank-custom',
    nameTr: 'Boş Özel Şablon',
    nameEn: 'Blank Custom Template',
    descTr: 'Kendi bölümünün derslerini sıfırdan tek ekranda topluca ekle.',
    descEn: 'Build your own department curriculum from scratch in one batch.',
    targetCredits: 120,
    courses: [
      { code: '', name: '', termIndex: 1, termLabel: '1. Dönem — Güz', credits: 5, icon: 'book-open', color: '#4285F4' },
    ],
  },
];
