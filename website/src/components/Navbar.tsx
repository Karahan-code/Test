import { useState } from 'react';
import { Download, Github, Menu, Moon, Sun, X } from 'lucide-react';
import { Lang, SiteCopy } from '../i18n';
import { ThemePalette } from '../theme';

interface NavbarProps {
  palette: ThemePalette;
  t: SiteCopy;
  lang: Lang;
  scrolled: boolean;
  onToggleLang: () => void;
  onToggleTheme: () => void;
}

const GITHUB_URL = 'https://github.com/Karahan-code/Test';

export function Navbar({
  palette,
  t,
  lang,
  scrolled,
  onToggleLang,
  onToggleTheme,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const iconSrc = `${import.meta.env.BASE_URL}assets/icon.png`;

  const links = [
    { href: '#features', label: t.nav.features },
    { href: '#demo', label: t.nav.demo },
    { href: '#gallery', label: t.nav.gallery },
    { href: '#download', label: t.nav.download },
    { href: '#changelog', label: t.nav.changelog },
    { href: '#faq', label: t.nav.faq },
  ];

  return (
    <header
      style={{
        backgroundColor: scrolled ? palette.glassNavBg : 'transparent',
        backdropFilter: scrolled ? 'blur(16px)' : 'none',
        WebkitBackdropFilter: scrolled ? 'blur(16px)' : 'none',
        borderBottomColor: scrolled ? palette.border : 'transparent',
      }}
      className="sticky top-0 z-40 border-b transition-colors duration-200"
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Brand */}
        <a href="#top" className="flex items-center gap-2.5">
          <img
            src={iconSrc}
            alt="Test"
            width={30}
            height={30}
            className="h-[30px] w-[30px] rounded-lg object-contain"
          />
          <span style={{ color: palette.text }} className="text-lg font-bold tracking-tight">
            Test
          </span>
        </a>

        {/* Desktop Nav Links */}
        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {links.map((lk) => (
            <a
              key={lk.href}
              href={lk.href}
              style={{ color: palette.subText }}
              className="rounded-lg px-3 py-1.5 text-sm font-medium transition-colors hover:opacity-100"
              onMouseEnter={(e) => {
                e.currentTarget.style.color = palette.text;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = palette.subText;
              }}
            >
              {lk.label}
            </a>
          ))}
        </nav>

        {/* Controls */}
        <div className="flex items-center gap-2">
          {/* TR / EN Pill */}
          <button
            type="button"
            onClick={onToggleLang}
            title={t.nav.switchLang}
            style={{
              backgroundColor: palette.surfaceBg,
              borderColor: palette.border,
              color: palette.subText,
            }}
            className="inline-flex h-9 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition-colors"
          >
            <span style={{ color: lang === 'tr' ? palette.accentBlue : palette.subText }}>TR</span>
            <span style={{ color: palette.mutedText }}>/</span>
            <span style={{ color: lang === 'en' ? palette.accentBlue : palette.subText }}>EN</span>
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            title={t.nav.switchTheme}
            aria-label={t.nav.switchTheme}
            style={{
              backgroundColor: palette.surfaceBg,
              borderColor: palette.border,
              color: palette.text,
            }}
            className="flex h-9 w-9 items-center justify-center rounded-full border transition-colors"
          >
            {palette.isDark ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {/* GitHub */}
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            title={t.nav.github}
            aria-label={t.nav.github}
            style={{
              backgroundColor: palette.surfaceBg,
              borderColor: palette.border,
              color: palette.text,
            }}
            className="hidden h-9 w-9 items-center justify-center rounded-full border transition-colors sm:flex"
          >
            <Github size={16} />
          </a>

          {/* Compact CTA */}
          <a
            href="#download"
            style={{ backgroundColor: palette.accentBlue, color: '#FFFFFF' }}
            className="hidden h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold shadow-sm transition-transform hover:scale-[1.02] sm:inline-flex"
          >
            <Download size={14} />
            <span>{t.nav.cta}</span>
          </a>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Menu"
            style={{
              backgroundColor: palette.surfaceBg,
              borderColor: palette.border,
              color: palette.text,
            }}
            className="flex h-9 w-9 items-center justify-center rounded-full border md:hidden"
          >
            {mobileOpen ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          style={{
            backgroundColor: palette.surfaceBg,
            borderTopColor: palette.border,
          }}
          className="border-t px-4 pb-4 pt-2 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {links.map((lk) => (
              <a
                key={lk.href}
                href={lk.href}
                onClick={() => setMobileOpen(false)}
                style={{ color: palette.text }}
                className="rounded-xl px-3 py-2.5 text-sm font-medium"
              >
                {lk.label}
              </a>
            ))}
            <div className="mt-2 flex items-center gap-2 pt-2" style={{ borderTop: `1px solid ${palette.border}` }}>
              <a
                href="#download"
                onClick={() => setMobileOpen(false)}
                style={{ backgroundColor: palette.accentBlue, color: '#FFFFFF' }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold"
              >
                <Download size={15} /> {t.nav.cta}
              </a>
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  borderColor: palette.border,
                  color: palette.text,
                  backgroundColor: palette.cardBg,
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl border px-4 py-2.5 text-sm font-medium"
              >
                <Github size={15} /> GitHub
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
