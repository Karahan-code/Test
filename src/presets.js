/**
 * Built-in Exam Presets / Profiles (Sınav Şablonları):
 * AÖF, KPSS, YKS, and Custom.
 */

export const EXAM_PRESETS = [
  {
    id: 'aof',
    nameTr: 'AÖF',
    nameEn: 'AÖF',
    questions: 20,
    minutes: 30,
    penaltyRule: 4,
    maxScore: 100,
    descTr: '20 soru · 30 dk · 4Y = 1D · 100 puan',
    descEn: '20 questions · 30 min · 4W = 1C · 100 pts',
  },
  {
    id: 'kpss',
    nameTr: 'KPSS',
    nameEn: 'KPSS',
    questions: 120,
    minutes: 130,
    penaltyRule: 4,
    maxScore: 100,
    descTr: '120 soru · 130 dk · 4Y = 1D · 100 puan',
    descEn: '120 questions · 130 min · 4W = 1C · 100 pts',
  },
  {
    id: 'yks',
    nameTr: 'YKS',
    nameEn: 'YKS',
    questions: 40,
    minutes: 60,
    penaltyRule: 4,
    maxScore: 100,
    descTr: '40 soru · 60 dk · 4Y = 1D · 100 puan',
    descEn: '40 questions · 60 min · 4W = 1C · 100 pts',
  },
  {
    id: 'custom',
    nameTr: 'Özel',
    nameEn: 'Custom',
    questions: null,
    minutes: null,
    penaltyRule: null,
    maxScore: null,
    descTr: 'Kayıtlı özel puanlama ve süre ayarları',
    descEn: 'Your custom penalty, max score, and duration',
  },
];

export function getExamPreset(id) {
  return EXAM_PRESETS.find((p) => p.id === id) || EXAM_PRESETS[EXAM_PRESETS.length - 1];
}
