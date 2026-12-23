export type ThemeMode = 'dark' | 'light';

export interface ThemePalette {
  mode: ThemeMode;
  isDark: boolean;
  pageBg: string;
  surfaceBg: string;
  cardBg: string;
  glassBg: string;
  glassNavBg: string;
  border: string;
  borderSubtle: string;
  text: string;
  subText: string;
  mutedText: string;
  accentBlue: string;
  accentBlueHover: string;
  accentBlueFill: string;
  accentBlueBorder: string;
  accentGreen: string;
  accentGreenFill: string;
  accentGreenBorder: string;
  accentRed: string;
  accentRedFill: string;
  accentRedBorder: string;
  accentAmber: string;
  accentAmberFill: string;
  accentPurple: string;
  accentCyan: string;
  trackBg: string;
  chipBg: string;
  shadowCard: string;
  shadowWindow: string;
}

export const themes: Record<ThemeMode, ThemePalette> = {
  dark: {
    mode: 'dark',
    isDark: true,
    pageBg: '#131314',
    surfaceBg: '#18191C',
    cardBg: '#1E1F22',
    glassBg: 'rgba(30, 31, 34, 0.72)',
    glassNavBg: 'rgba(19, 19, 20, 0.78)',
    border: '#2D2F33',
    borderSubtle: '#26282C',
    text: '#E8EAED',
    subText: '#9AA0A6',
    mutedText: '#71767C',
    accentBlue: '#4285F4',
    accentBlueHover: '#5A95F5',
    accentBlueFill: '#14233B',
    accentBlueBorder: '#2B4A7A',
    accentGreen: '#34A853',
    accentGreenFill: '#132218',
    accentGreenBorder: '#1F4D2E',
    accentRed: '#EA4335',
    accentRedFill: '#261517',
    accentRedBorder: '#5B2326',
    accentAmber: '#F59E0B',
    accentAmberFill: '#2A2310',
    accentPurple: '#A855F7',
    accentCyan: '#06B6D4',
    trackBg: '#2D2F33',
    chipBg: '#26282C',
    shadowCard: '0 20px 50px rgba(0, 0, 0, 0.45)',
    shadowWindow: '0 32px 80px rgba(0, 0, 0, 0.65)',
  },
  light: {
    mode: 'light',
    isDark: false,
    pageBg: '#F8F9FA',
    surfaceBg: '#FFFFFF',
    cardBg: '#FFFFFF',
    glassBg: 'rgba(255, 255, 255, 0.80)',
    glassNavBg: 'rgba(248, 249, 250, 0.84)',
    border: '#DADCE0',
    borderSubtle: '#E8EAED',
    text: '#202124',
    subText: '#5F6368',
    mutedText: '#80868B',
    accentBlue: '#1A73E8',
    accentBlueHover: '#1765CC',
    accentBlueFill: '#E8F0FE',
    accentBlueBorder: '#AECBFA',
    accentGreen: '#1E8E3E',
    accentGreenFill: '#E6F4EA',
    accentGreenBorder: '#B7DFC4',
    accentRed: '#D93025',
    accentRedFill: '#FCE8E6',
    accentRedBorder: '#F6AEA9',
    accentAmber: '#D97706',
    accentAmberFill: '#FEF7E0',
    accentPurple: '#9333EA',
    accentCyan: '#0891B2',
    trackBg: '#E8EAED',
    chipBg: '#F1F3F4',
    shadowCard: '0 16px 40px rgba(32, 33, 36, 0.08)',
    shadowWindow: '0 28px 70px rgba(32, 33, 36, 0.14)',
  },
};

export function hexToRgba(hex: string, alpha: number): string {
  const m = hex.trim().match(/^#([0-9A-Fa-f]{6})$/);
  if (!m) return `rgba(66, 133, 244, ${alpha})`;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
