import { ExternalLink, Sparkles, Tag } from 'lucide-react';
import { Lang, SiteCopy } from '../i18n';
import { useChangelog } from '../hooks/useChangelog';
import { hexToRgba, ThemePalette } from '../theme';

interface ChangelogSectionProps {
  palette: ThemePalette;
  t: SiteCopy;
  lang: Lang;
}

const RELEASES_URL = 'https://github.com/Karahan-code/Test/releases';

function formatReleaseDate(iso: string, lang: Lang): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-US', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export function ChangelogSection({ palette, t, lang }: ChangelogSectionProps) {
  const { releases } = useChangelog();

  return (
    <section id="changelog" className="relative z-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div className="mx-auto max-w-4xl">
        <div className="mb-10 text-center">
          <div style={{ color: palette.accentGreen }} className="text-xs font-bold uppercase tracking-widest">
            {t.changelog.eyebrow}
          </div>
          <h2
            style={{ color: palette.text }}
            className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl"
          >
            {t.changelog.title}
          </h2>
          <p style={{ color: palette.subText }} className="mx-auto mt-3 max-w-xl text-sm sm:text-base">
            {t.changelog.subtitle}
          </p>
        </div>

        {releases.length > 0 ? (
          <div className="space-y-4">
            {releases.slice(0, 4).map((rel, idx) => {
              const isLatest = idx === 0;
              const dateStr = formatReleaseDate(rel.publishedAt, lang);
              return (
                <article
                  key={rel.tag}
                  style={{
                    backgroundColor: palette.glassBg,
                    borderColor: isLatest ? hexToRgba(palette.accentBlue, 0.55) : palette.border,
                    backdropFilter: 'blur(12px)',
                    WebkitBackdropFilter: 'blur(12px)',
                  }}
                  className="rounded-2xl border p-5 transition-colors sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        style={{
                          backgroundColor: isLatest
                            ? hexToRgba(palette.accentBlue, palette.isDark ? 0.2 : 0.12)
                            : palette.surfaceBg,
                          borderColor: isLatest ? hexToRgba(palette.accentBlue, 0.5) : palette.border,
                          color: isLatest ? palette.accentBlue : palette.text,
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold"
                      >
                        <Tag size={12} /> {rel.tag}
                      </span>
                      {isLatest && (
                        <span
                          style={{
                            backgroundColor: palette.accentGreenFill,
                            borderColor: hexToRgba(palette.accentGreen, 0.45),
                            color: palette.accentGreen,
                          }}
                          className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                        >
                          <Sparkles size={11} /> {t.changelog.latestBadge}
                        </span>
                      )}
                      {rel.name && rel.name !== rel.tag && (
                        <span style={{ color: palette.text }} className="text-sm font-bold">
                          {rel.name}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs">
                      {dateStr && <span style={{ color: palette.mutedText }}>{dateStr}</span>}
                      <a
                        href={rel.htmlUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: palette.accentBlue }}
                        className="inline-flex items-center gap-1 font-semibold hover:underline"
                      >
                        {t.changelog.viewRelease} <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>

                  {rel.bullets.length > 0 ? (
                    <ul className="mt-4 space-y-2">
                      {rel.bullets.map((line, bi) => (
                        <li key={bi} className="flex items-start gap-2.5 text-sm leading-relaxed">
                          <span
                            style={{ backgroundColor: isLatest ? palette.accentBlue : palette.accentGreen }}
                            className="mt-2 h-1.5 w-1.5 flex-none rounded-full"
                          />
                          <span style={{ color: palette.subText }}>{line}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p style={{ color: palette.subText }} className="mt-3 text-sm">
                      {t.changelog.noNotes}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          /* Graceful static fallback card when offline or rate-limited */
          <div
            style={{
              backgroundColor: palette.glassBg,
              borderColor: hexToRgba(palette.accentBlue, 0.45),
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
            }}
            className="rounded-2xl border p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  style={{
                    backgroundColor: hexToRgba(palette.accentBlue, palette.isDark ? 0.2 : 0.12),
                    borderColor: hexToRgba(palette.accentBlue, 0.5),
                    color: palette.accentBlue,
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold"
                >
                  <Tag size={12} /> v1.8.0
                </span>
                <span
                  style={{
                    backgroundColor: palette.accentGreenFill,
                    borderColor: hexToRgba(palette.accentGreen, 0.45),
                    color: palette.accentGreen,
                  }}
                  className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
                >
                  <Sparkles size={11} /> {t.changelog.latestBadge}
                </span>
              </div>
              <a
                href={RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: palette.accentBlue }}
                className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
              >
                {t.changelog.allReleases} <ExternalLink size={12} />
              </a>
            </div>
            <ul className="mt-4 space-y-2">
              {t.changelog.fallbackBullets.map((item, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed">
                  <span
                    style={{ backgroundColor: palette.accentBlue }}
                    className="mt-2 h-1.5 w-1.5 flex-none rounded-full"
                  />
                  <span style={{ color: palette.subText }}>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-6 text-center">
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              backgroundColor: palette.surfaceBg,
              borderColor: palette.border,
              color: palette.text,
            }}
            className="inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-xs font-semibold transition-colors hover:opacity-90"
          >
            {t.changelog.allReleases} <ExternalLink size={13} />
          </a>
        </div>
      </div>
    </section>
  );
}
