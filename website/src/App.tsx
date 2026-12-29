import { useEffect, useState } from 'react';
import { copy, Lang } from './i18n';
import { ThemeMode, themes } from './theme';
import { useRelease } from './hooks/useRelease';
import { useReducedMotion, useScrollState } from './hooks/useParallax';
import { BackgroundParallax } from './components/BackgroundParallax';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { PdfTransformStage } from './components/PdfTransformStage';
import { LiveDemoSection } from './components/LiveDemoSection';
import { BentoFeaturesSection } from './components/BentoFeaturesSection';
import { GallerySection } from './components/GallerySection';
import { DownloadSection } from './components/DownloadSection';
import { ChangelogSection } from './components/ChangelogSection';
import { FaqFooterSection } from './components/FaqFooterSection';

const THEME_KEY = 'test-web-theme';
const LANG_KEY = 'test-web-lang';

export default function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [lang, setLang] = useState<Lang>(() => {
    try {
      return localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'tr';
    } catch {
      return 'tr';
    }
  });

  const palette = themes[themeMode];
  const t = copy[lang];
  const release = useRelease();
  const reducedMotion = useReducedMotion();
  const scroll = useScrollState();

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, themeMode);
    } catch {
      /* ignore */
    }
    document.documentElement.className = themeMode === 'dark' ? 'theme-dark' : 'theme-light';
    document.documentElement.style.backgroundColor = palette.pageBg;
    document.body.style.backgroundColor = palette.pageBg;
    document.body.style.color = palette.text;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', palette.pageBg);
  }, [themeMode, palette.pageBg, palette.text]);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* ignore */
    }
    document.documentElement.lang = lang;
    document.title =
      lang === 'tr'
        ? "Test — Çıkmış Sınav PDF'lerini Saniyeler İçinde Etkileşimli Teste Dönüştür"
        : 'Test — Turn Exam PDFs Into Interactive Quizzes in Seconds';
  }, [lang]);

  return (
    <div
      style={{ backgroundColor: palette.pageBg, color: palette.text }}
      className="relative min-h-screen overflow-x-clip transition-colors duration-200"
    >
      <BackgroundParallax
        palette={palette}
        scrollY={scroll.scrollY}
        progress={scroll.progress}
        reducedMotion={reducedMotion}
      />

      <Navbar
        palette={palette}
        t={t}
        lang={lang}
        scrolled={scroll.scrolled}
        onToggleLang={() => setLang((prev) => (prev === 'tr' ? 'en' : 'tr'))}
        onToggleTheme={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      <main className="relative z-10">
        {/* A. Hero + Live GitHub Releases */}
        <HeroSection
          palette={palette}
          t={t}
          release={release}
          scrollY={scroll.scrollY}
          reducedMotion={reducedMotion}
        />

        {/* B. Scroll-Linked PDF -> Test Transformation Stage */}
        <PdfTransformStage
          palette={palette}
          t={t}
          reducedMotion={reducedMotion}
        />

        {/* C. Live Interactive 3-Question Mini-Quiz Demo */}
        <LiveDemoSection palette={palette} t={t} release={release} />

        {/* D. Apple-Style Bento Features Grid */}
        <BentoFeaturesSection palette={palette} t={t} />

        {/* E. Screenshot Gallery with Tabs & Lightbox */}
        <GallerySection palette={palette} t={t} lang={lang} />

        {/* F. 3-Step Installation & Windows SmartScreen Visual Guide */}
        <DownloadSection palette={palette} t={t} release={release} />

        {/* G. Live GitHub Releases Changelog */}
        <ChangelogSection palette={palette} t={t} lang={lang} />

        {/* H. Animated FAQ Accordion, Final CTA & Minimalist Footer */}
        <FaqFooterSection palette={palette} t={t} release={release} />
      </main>
    </div>
  );
}
