import { useState } from 'react';
import { ChevronDown, Download, Github, Star } from 'lucide-react';
import { SiteCopy } from '../i18n';
import { ReleaseInfo } from '../hooks/useRelease';
import { hexToRgba, ThemePalette } from '../theme';

interface FaqFooterSectionProps {
  palette: ThemePalette;
  t: SiteCopy;
  release: ReleaseInfo;
}

const GITHUB_URL = 'https://github.com/Karahan-code/Test';

export function FaqFooterSection({ palette, t, release }: FaqFooterSectionProps) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const iconSrc = `${import.meta.env.BASE_URL}assets/icon.png`;

  return (
    <>
      {/* Smooth Animated FAQ Accordion */}
      <section id="faq" className="relative z-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
        <div className="mx-auto max-w-3xl">
          <div className="mb-10 text-center">
            <div style={{ color: palette.accentBlue }} className="text-xs font-bold uppercase tracking-widest">
              {t.faq.eyebrow}
            </div>
            <h2
              style={{ color: palette.text }}
              className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl"
            >
              {t.faq.title}
            </h2>
            <p style={{ color: palette.subText }} className="mt-3 text-sm sm:text-base">
              {t.faq.subtitle}
            </p>
          </div>

          <div className="space-y-3">
            {t.faq.items.map((item, idx) => {
              const isOpen = openIdx === idx;
              return (
                <div
                  key={item.q}
                  style={{
                    backgroundColor: palette.glassBg,
                    borderColor: isOpen ? hexToRgba(palette.accentBlue, 0.6) : palette.border,
                    backdropFilter: 'blur(12px)',
                    WebkitBackdropFilter: 'blur(12px)',
                  }}
                  className="overflow-hidden rounded-2xl border transition-colors duration-200"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenIdx(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                  >
                    <span style={{ color: palette.text }} className="text-sm font-bold sm:text-base">
                      {item.q}
                    </span>
                    <ChevronDown
                      size={18}
                      style={{
                        color: isOpen ? palette.accentBlue : palette.subText,
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      }}
                      className="flex-none transition-transform duration-200 ease-out"
                    />
                  </button>

                  {/* Smooth CSS Grid height transition (0fr -> 1fr) */}
                  <div
                    style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
                    className="grid transition-[grid-template-rows,opacity] duration-200 ease-out"
                  >
                    <div className="overflow-hidden">
                      <p
                        style={{ color: palette.subText, opacity: isOpen ? 1 : 0 }}
                        className="px-5 pb-5 text-sm leading-relaxed transition-opacity duration-200"
                      >
                        {item.a}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Glowing Parallax CTA Banner */}
      <section className="relative z-10 px-4 pb-16 pt-4 sm:px-6 lg:px-8">
        <div
          style={{
            backgroundColor: palette.cardBg,
            borderColor: hexToRgba(palette.accentBlue, 0.45),
            backgroundImage: `radial-gradient(circle at 20% 0%, ${hexToRgba(
              palette.accentBlue,
              palette.isDark ? 0.24 : 0.14
            )} 0%, transparent 55%), radial-gradient(circle at 85% 100%, ${hexToRgba(
              palette.accentGreen,
              palette.isDark ? 0.2 : 0.12
            )} 0%, transparent 55%)`,
            boxShadow: palette.shadowWindow,
          }}
          className="mx-auto max-w-5xl overflow-hidden rounded-3xl border px-6 py-12 text-center sm:px-12 sm:py-16"
        >
          <img
            src={iconSrc}
            alt="Test"
            width={56}
            height={56}
            className="mx-auto mb-5 h-14 w-14 rounded-2xl shadow-lg"
          />
          <h2
            style={{ color: palette.text }}
            className="mx-auto max-w-2xl text-2xl font-extrabold tracking-tight sm:text-4xl"
          >
            {t.ctaFooter.title}
          </h2>
          <p style={{ color: palette.subText }} className="mx-auto mt-3 max-w-xl text-sm sm:text-base">
            {t.ctaFooter.subtitle}
          </p>

          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a
              href={release.setupUrl}
              target={release.setupUrl.endsWith('.exe') ? undefined : '_blank'}
              rel="noopener noreferrer"
              style={{
                backgroundColor: palette.accentBlue,
                color: '#FFFFFF',
                boxShadow: `0 12px 32px -6px ${hexToRgba(palette.accentBlue, 0.5)}`,
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full px-7 py-3.5 text-sm font-bold transition-transform hover:scale-[1.02] sm:w-auto"
            >
              <Download size={17} /> {t.ctaFooter.btnSetup}
            </a>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                backgroundColor: palette.surfaceBg,
                borderColor: palette.border,
                color: palette.text,
              }}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border px-6 py-3.5 text-sm font-semibold transition-transform hover:scale-[1.02] sm:w-auto"
            >
              <Star size={16} style={{ color: palette.accentAmber }} /> {t.ctaFooter.btnGithub}
            </a>
          </div>
        </div>
      </section>

      {/* Compact Minimalist Footer */}
      <footer
        style={{ borderTopColor: palette.border }}
        className="relative z-10 border-t px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <img src={iconSrc} alt="Test" width={22} height={22} className="h-[22px] w-[22px] rounded-md" />
            <span style={{ color: palette.text }} className="text-sm font-bold">
              Test
            </span>
            <span style={{ color: palette.mutedText }}>·</span>
            <span style={{ color: palette.subText }} className="text-xs">
              {t.ctaFooter.madeBy}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-4 text-xs font-medium">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: palette.subText }}
              className="inline-flex items-center gap-1 hover:underline"
            >
              <Github size={13} /> {t.ctaFooter.links.github}
            </a>
            <a
              href="#changelog"
              style={{ color: palette.subText }}
              className="hover:underline"
            >
              {t.ctaFooter.links.changelog}
            </a>
            <a
              href={`${GITHUB_URL}/releases`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: palette.subText }}
              className="hover:underline"
            >
              {t.ctaFooter.links.releases}
            </a>
            <a
              href={`${GITHUB_URL}/issues`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: palette.subText }}
              className="hover:underline"
            >
              {t.ctaFooter.links.issues}
            </a>
            <a
              href={`${GITHUB_URL}/blob/main/LICENSE`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: palette.subText }}
              className="hover:underline"
            >
              {t.ctaFooter.links.license}
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}
