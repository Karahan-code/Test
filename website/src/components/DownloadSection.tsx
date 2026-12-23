import {
  ArrowUpRight,
  Check,
  Download,
  Lock,
  Package,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { SiteCopy } from '../i18n';
import { ReleaseInfo } from '../hooks/useRelease';
import { hexToRgba, ThemePalette } from '../theme';

interface DownloadSectionProps {
  palette: ThemePalette;
  t: SiteCopy;
  release: ReleaseInfo;
}

export function DownloadSection({ palette, t, release }: DownloadSectionProps) {
  return (
    <section id="download" className="relative z-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div className="mx-auto max-w-5xl">
        <div className="mb-10 text-center">
          <div style={{ color: palette.accentBlue }} className="text-xs font-bold uppercase tracking-widest">
            {t.download.eyebrow}
          </div>
          <h2
            style={{ color: palette.text }}
            className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl"
          >
            {t.download.title}
          </h2>
          <p style={{ color: palette.subText }} className="mx-auto mt-3 max-w-xl text-sm sm:text-base">
            {t.download.subtitle}
          </p>
        </div>

        {/* Setup vs Portable Download Cards */}
        <div className="grid gap-5 md:grid-cols-2">
          {/* Recommended Setup Card */}
          <div
            style={{
              backgroundColor: palette.glassBg,
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              borderTopWidth: 3,
              borderTopColor: palette.accentBlue,
              borderRightColor: palette.accentBlueBorder,
              borderBottomColor: palette.accentBlueBorder,
              borderLeftColor: palette.accentBlueBorder,
              boxShadow: `0 22px 52px -16px ${hexToRgba(palette.accentBlue, palette.isDark ? 0.34 : 0.2)}`,
            }}
            className="flex flex-col justify-between rounded-3xl border p-6 sm:p-7"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  style={{
                    backgroundColor: palette.accentBlueFill,
                    borderColor: palette.accentBlueBorder,
                    color: palette.isDark ? '#8AB4F8' : '#1967D2',
                  }}
                  className="rounded-full border px-3 py-1 text-[11px] font-bold"
                >
                  {t.download.recommended}
                </span>
                <span style={{ color: palette.subText }} className="text-xs font-bold tabular-nums">
                  {release.version}
                  {release.setupSizeMB ? ` · ${release.setupSizeMB}` : ''}
                </span>
              </div>

              <h3 style={{ color: palette.text }} className="mt-4 text-2xl font-extrabold">
                {t.download.setupTitle}
              </h3>
              <p style={{ color: palette.subText }} className="mt-2 text-sm leading-relaxed">
                {t.download.setupDesc}
              </p>

              <ul className="mt-5 space-y-2.5">
                {t.download.setupBullets.map((b) => (
                  <li key={b} className="flex items-center gap-2.5 text-sm">
                    <span
                      style={{
                        backgroundColor: palette.accentGreenFill,
                        color: palette.accentGreen,
                      }}
                      className="flex h-5 w-5 flex-none items-center justify-center rounded-full"
                    >
                      <Check size={12} />
                    </span>
                    <span style={{ color: palette.text }}>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            <a
              href={release.setupUrl}
              target={release.setupUrl.endsWith('.exe') ? undefined : '_blank'}
              rel="noopener noreferrer"
              style={{ backgroundColor: palette.accentBlue, color: '#FFFFFF' }}
              className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold shadow-md transition-transform hover:scale-[1.015]"
            >
              <Download size={17} />
              <span>
                {t.download.setupBtn} ({release.version})
              </span>
            </a>
          </div>

          {/* Portable Card */}
          <div
            style={{
              backgroundColor: palette.glassBg,
              backdropFilter: 'blur(14px)',
              WebkitBackdropFilter: 'blur(14px)',
              borderTopWidth: 3,
              borderTopColor: palette.accentGreen,
              borderRightColor: palette.border,
              borderBottomColor: palette.border,
              borderLeftColor: palette.border,
              boxShadow: palette.shadowCard,
            }}
            className="flex flex-col justify-between rounded-3xl border p-6 sm:p-7"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  style={{
                    backgroundColor: palette.accentGreenFill,
                    borderColor: palette.accentGreenBorder,
                    color: palette.accentGreen,
                  }}
                  className="rounded-full border px-3 py-1 text-[11px] font-bold"
                >
                  {t.download.noInstall}
                </span>
                <span style={{ color: palette.subText }} className="text-xs font-bold tabular-nums">
                  {release.version}
                  {release.portableSizeMB ? ` · ${release.portableSizeMB}` : ''}
                </span>
              </div>

              <h3 style={{ color: palette.text }} className="mt-4 text-2xl font-extrabold">
                {t.download.portableTitle}
              </h3>
              <p style={{ color: palette.subText }} className="mt-2 text-sm leading-relaxed">
                {t.download.portableDesc}
              </p>

              <ul className="mt-5 space-y-2.5">
                {t.download.portableBullets.map((b) => (
                  <li key={b} className="flex items-center gap-2.5 text-sm">
                    <span
                      style={{
                        backgroundColor: palette.accentBlueFill,
                        color: palette.accentBlue,
                      }}
                      className="flex h-5 w-5 flex-none items-center justify-center rounded-full"
                    >
                      <Check size={12} />
                    </span>
                    <span style={{ color: palette.text }}>{b}</span>
                  </li>
                ))}
              </ul>
            </div>

            <a
              href={release.portableUrl}
              target={release.portableUrl.endsWith('.exe') ? undefined : '_blank'}
              rel="noopener noreferrer"
              style={{
                backgroundColor: palette.surfaceBg,
                borderColor: palette.border,
                color: palette.text,
              }}
              className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-2xl border py-3.5 text-sm font-bold transition-transform hover:scale-[1.015]"
            >
              <Package size={17} style={{ color: palette.accentGreen }} />
              <span>
                {t.download.portableBtn} ({release.version})
              </span>
            </a>
          </div>
        </div>

        <div className="mt-4 text-center">
          <a
            href={release.releasePageUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: palette.subText }}
            className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
          >
            <span>{t.download.allReleases}</span>
            <ArrowUpRight size={13} />
          </a>
        </div>

        {/* Visual Windows SmartScreen Helper */}
        <div
          style={{
            backgroundColor: palette.glassBg,
            borderColor: palette.border,
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
          }}
          className="mt-10 rounded-3xl border p-6 sm:p-8"
        >
          <div className="grid items-center gap-7 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="flex items-center gap-2.5">
                <span
                  style={{
                    backgroundColor: palette.accentAmberFill,
                    color: palette.accentAmber,
                  }}
                  className="flex h-9 w-9 flex-none items-center justify-center rounded-xl"
                >
                  <ShieldAlert size={19} />
                </span>
                <h3 style={{ color: palette.text }} className="text-lg font-bold leading-snug">
                  {t.download.smartScreenTitle}
                </h3>
              </div>

              <p style={{ color: palette.subText }} className="mt-3 text-sm leading-relaxed">
                {t.download.smartScreenDesc}
              </p>

              <div className="mt-4 space-y-2.5">
                <div
                  style={{
                    backgroundColor: palette.surfaceBg,
                    borderColor: palette.border,
                    color: palette.text,
                  }}
                  className="flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold sm:text-sm"
                >
                  <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[#F59E0B] text-[11px] font-extrabold text-[#131314]">
                    1
                  </span>
                  <span>{t.download.smartScreenStep1.replace(/^①\s*/, '')}</span>
                </div>
                <div
                  style={{
                    backgroundColor: palette.surfaceBg,
                    borderColor: palette.border,
                    color: palette.text,
                  }}
                  className="flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold sm:text-sm"
                >
                  <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[#34A853] text-[11px] font-extrabold text-[#FFFFFF]">
                    2
                  </span>
                  <span>{t.download.smartScreenStep2.replace(/^②\s*/, '')}</span>
                </div>
              </div>
            </div>

            {/* Authentic Miniature Windows SmartScreen Dialog Replica */}
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-[#2A78C8] bg-[#005A9E] p-5 text-[#FFFFFF] shadow-2xl">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-base font-bold sm:text-lg">{t.download.smartScreenWindowTitle}</h4>
                  <span className="text-xs opacity-75">✕</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#E3F2FD]">
                  {t.download.smartScreenBody}
                </p>

                {/* Step 1 Highlight: More info */}
                <div className="mt-3 inline-flex items-center gap-2">
                  <span className="rounded-md border-2 border-[#FDD663] bg-[#004578] px-2 py-0.5 text-xs font-bold underline">
                    {t.download.smartScreenMoreInfo}
                  </span>
                  <span className="rounded-full bg-[#FDD663] px-2 py-0.5 text-[10px] font-extrabold text-[#131314]">
                    ①
                  </span>
                </div>

                {/* Expanded info lines */}
                <div className="mt-3 space-y-0.5 rounded-lg bg-[#004A82] px-3 py-2 text-[11px] text-[#E3F2FD]">
                  <div>{t.download.smartScreenAppLine.replace('1.7.0', release.version.replace(/^v/, ''))}</div>
                  <div>{t.download.smartScreenPubLine}</div>
                </div>

                {/* Step 2 Highlight: Run anyway button */}
                <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="rounded-full bg-[#34A853] px-2 py-0.5 text-[10px] font-extrabold text-[#FFFFFF]">
                      ②
                    </span>
                    <span className="rounded border-2 border-[#34A853] bg-[#004578] px-3.5 py-1.5 text-xs font-bold text-[#FFFFFF] shadow">
                      {t.download.smartScreenRunAnyway}
                    </span>
                  </div>
                  <span className="rounded border border-[#FFFFFF66] bg-[#004A82] px-3.5 py-1.5 text-xs font-medium text-[#E3F2FD]">
                    {t.download.smartScreenDontRun}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Open-Source Privacy Guarantee Bar */}
          <div
            style={{
              backgroundColor: palette.accentGreenFill,
              borderColor: palette.accentGreenBorder,
              color: palette.accentGreen,
            }}
            className="mt-6 flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold"
          >
            <ShieldCheck size={16} className="flex-none" />
            <Lock size={14} className="hidden flex-none sm:inline" />
            <span>{t.download.privacyBanner}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
