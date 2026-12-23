import { useEffect, useState } from 'react';
import {
  Check,
  Crop,
  FileText,
  Maximize2,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { GalleryTabCopy, Lang, SiteCopy } from '../i18n';
import { hexToRgba, ThemePalette } from '../theme';

interface GallerySectionProps {
  palette: ThemePalette;
  t: SiteCopy;
  lang: Lang;
}

export function GallerySection({ palette, t, lang }: GallerySectionProps) {
  const [activeId, setActiveId] = useState<GalleryTabCopy['id']>('dashboard');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [lightboxSrc, setLightboxSrc] = useState<{ src: string; title: string } | null>(null);

  const activeTab = t.gallery.tabs.find((x) => x.id === activeId) || t.gallery.tabs[0];
  const imgSrc = `${import.meta.env.BASE_URL}assets/${activeTab.file}`;
  const isFallback = Boolean(failedImages[activeTab.file]);

  useEffect(() => {
    if (!lightboxSrc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxSrc(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxSrc]);

  return (
    <section id="gallery" className="relative z-10 px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 text-center">
          <div style={{ color: palette.accentPurple }} className="text-xs font-bold uppercase tracking-widest">
            {t.gallery.eyebrow}
          </div>
          <h2
            style={{ color: palette.text }}
            className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl"
          >
            {t.gallery.title}
          </h2>
          <p style={{ color: palette.subText }} className="mx-auto mt-3 max-w-xl text-sm sm:text-base">
            {t.gallery.subtitle}
          </p>
        </div>

        {/* Tab Pill Switcher */}
        <div className="mb-6 flex justify-center">
          <div
            style={{
              backgroundColor: palette.surfaceBg,
              borderColor: palette.border,
            }}
            className="inline-flex flex-wrap justify-center gap-1 rounded-2xl border p-1.5"
            role="tablist"
          >
            {t.gallery.tabs.map((tab) => {
              const active = tab.id === activeId;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveId(tab.id)}
                  style={
                    active
                      ? { backgroundColor: palette.accentBlue, color: '#FFFFFF' }
                      : { backgroundColor: 'transparent', color: palette.subText }
                  }
                  className="rounded-xl px-3.5 py-2 text-xs font-semibold transition-all sm:px-4 sm:text-sm"
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Preview Frame */}
        <div
          style={{
            backgroundColor: palette.cardBg,
            borderColor: palette.border,
            boxShadow: palette.shadowWindow,
          }}
          className="overflow-hidden rounded-3xl border"
        >
          <div
            style={{
              backgroundColor: palette.surfaceBg,
              borderBottomColor: palette.border,
            }}
            className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3"
          >
            <div className="min-w-0">
              <div style={{ color: palette.text }} className="truncate text-sm font-bold">
                {activeTab.title}
              </div>
              <div style={{ color: palette.subText }} className="truncate text-xs">
                {activeTab.caption}
              </div>
            </div>
            {!isFallback && (
              <button
                type="button"
                onClick={() => setLightboxSrc({ src: imgSrc, title: activeTab.title })}
                style={{
                  borderColor: palette.border,
                  color: palette.subText,
                }}
                className="inline-flex flex-none items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors"
              >
                <Maximize2 size={12} /> {t.gallery.zoomHint}
              </button>
            )}
          </div>

          <div key={activeTab.id} className="relative bg-[#131314]">
            {isFallback ? (
              activeTab.id === 'import' ? (
                <ImportMockupFallback lang={lang} />
              ) : (
                <SettingsMockupFallback lang={lang} />
              )
            ) : (
              <button
                type="button"
                onClick={() => setLightboxSrc({ src: imgSrc, title: activeTab.title })}
                className="group relative block w-full cursor-zoom-in text-left"
              >
                <img
                  src={imgSrc}
                  alt={activeTab.title}
                  onError={() => setFailedImages((prev) => ({ ...prev, [activeTab.file]: true }))}
                  className="block max-h-[540px] w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.008]"
                />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Fullscreen Lightbox */}
      {lightboxSrc && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxSrc(null)}
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.86)', backdropFilter: 'blur(8px)' }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4 sm:p-8"
        >
          <div className="mb-3 flex w-full max-w-6xl items-center justify-between text-[#E8EAED]">
            <span className="truncate text-sm font-semibold">{lightboxSrc.title}</span>
            <button
              type="button"
              onClick={() => setLightboxSrc(null)}
              style={{ backgroundColor: '#1E1F22', borderColor: '#2D2F33', color: '#E8EAED' }}
              className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold"
            >
              <X size={14} /> {t.gallery.closeLightbox}
            </button>
          </div>
          <img
            src={lightboxSrc.src}
            alt={lightboxSrc.title}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-full rounded-2xl border border-[#2D2F33] object-contain shadow-2xl"
          />
        </div>
      )}
    </section>
  );
}

/** Graceful CSS UI mockup shown if `website/public/assets/import.png` is not yet provided. */
function ImportMockupFallback({ lang }: { lang: Lang }) {
  const tr = lang === 'tr';
  return (
    <div className="bg-[#131314] p-5 text-[#E8EAED] sm:p-8">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2B4A7A] bg-[#14233B] px-4 py-3">
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#8AB4F8]">
            <FileText size={16} />
            <span>{tr ? 'Birden fazla kitapçık algılandı (2)' : 'Multiple booklets detected (2)'}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-lg bg-[#4285F4] px-2.5 py-1 text-[11px] font-bold text-[#FFFFFF]">
              {tr ? 'A Grubu (20 soru)' : 'Booklet A (20 Qs)'}
            </span>
            <span className="rounded-lg border border-[#2D2F33] bg-[#1E1F22] px-2.5 py-1 text-[11px] text-[#9AA0A6]">
              {tr ? 'B Grubu (20 soru)' : 'Booklet B (20 Qs)'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#2D2F33] bg-[#1E1F22] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[#9AA0A6]">{tr ? 'Soru 11' : 'Question 11'}</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-[#1F4D2E] bg-[#132218] px-2 py-0.5 text-[10px] font-bold text-[#34A853]">
                <Check size={10} /> {tr ? 'Doğrulandı' : 'Verified'}
              </span>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2D2F33] bg-[#26282C] px-3 py-1 text-[11px] font-semibold text-[#E8EAED]">
              <Crop size={12} className="text-[#4285F4]" />
              {tr ? 'PDF sayfasını gör & kırp' : 'View PDF page & crop'}
            </span>
          </div>

          <div className="rounded-xl border border-[#2D2F33] bg-[#131314] px-3.5 py-2.5 text-sm font-medium text-[#E8EAED]">
            {tr
              ? "CraftCMS'nin istenilen yönde işlevler kazanması için kullanılacak eklenti dosyaları aşağıdaki klasörlerin hangisinde bulunur?"
              : 'In CraftCMS, which directory stores the plugin files used to extend system functionality?'}
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {[
              ['A', 'Templates', false],
              ['B', 'Storage', false],
              ['C', 'Plugins', true],
              ['D', 'Backups', false],
            ].map(([k, txt, ok]) => (
              <div
                key={String(k)}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                  ok
                    ? 'border-[#34A853] bg-[#132218] text-[#E8EAED]'
                    : 'border-[#2D2F33] bg-[#131314] text-[#9AA0A6]'
                }`}
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                    ok ? 'bg-[#34A853] text-[#FFFFFF]' : 'bg-[#2D2F33] text-[#E8EAED]'
                  }`}
                >
                  {ok ? <Check size={11} /> : k}
                </span>
                <span className="font-medium">{txt}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Graceful CSS UI mockup shown if `website/public/assets/settings.png` is not yet provided. */
function SettingsMockupFallback({ lang }: { lang: Lang }) {
  const tr = lang === 'tr';
  return (
    <div className="bg-[#131314] p-5 text-[#E8EAED] sm:p-8">
      <div className="mx-auto grid max-w-3xl gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-[#2D2F33] bg-[#1E1F22] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold text-[#E8EAED]">
            <Moon size={14} className="text-[#4285F4]" />
            <span>{tr ? 'Görünüm & Ses / Okuma (TTS)' : 'Appearance & Audio / TTS'}</span>
          </div>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-[#2D2F33] bg-[#131314] px-3 py-2">
              <span className="text-[#9AA0A6]">{tr ? 'Tema & Dil' : 'Theme & Language'}</span>
              <span className="font-semibold text-[#4285F4]">Dark · TR / EN</span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-[#2D2F33] bg-[#131314] px-3 py-2">
              <span className="inline-flex items-center gap-1.5 text-[#9AA0A6]">
                <Volume2 size={13} className="text-[#34A853]" /> {tr ? 'Sesli Okuma (TTS)' : 'Read Aloud (TTS)'}
              </span>
              <span className="font-semibold text-[#34A853]">1.0x · tr-TR</span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#2D2F33] bg-[#1E1F22] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold text-[#E8EAED]">
            <Sparkles size={14} className="text-[#A855F7]" />
            <span>{tr ? 'Akıllı YZ (İsteğe Bağlı)' : 'Smart AI (Optional)'}</span>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {[
              ['Gemini 2.5 Flash', '#34A853'],
              ['OpenRouter :free', '#34A853'],
              ['Groq Llama 3.3', '#34A853'],
              ['Ollama (Yerel)', '#06B6D4'],
            ].map(([lbl, col]) => (
              <span
                key={lbl}
                style={{
                  borderColor: hexToRgba(col, 0.45),
                  backgroundColor: hexToRgba(col, 0.14),
                  color: col,
                }}
                className="rounded-full border px-2.5 py-0.5 font-semibold"
              >
                {lbl}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-[#2D2F33] bg-[#1E1F22] p-4 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck size={16} className="text-[#34A853]" />
              <div>
                <div className="text-xs font-bold text-[#E8EAED]">
                  {tr ? 'Otomatik Güncellemeler · v1.7.0' : 'Auto-Updates · v1.7.0'}
                </div>
                <div className="text-[11px] text-[#9AA0A6]">
                  {tr
                    ? 'GitHub Releases üzerinden yeni sürümleri otomatik denetler.'
                    : 'Checks GitHub Releases automatically for new versions.'}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2B4A7A] bg-[#14233B] px-3 py-1 text-[11px] font-semibold text-[#8AB4F8]">
              <RefreshCw size={11} /> {tr ? 'Güncel (v1.7.0)' : 'Up to date (v1.7.0)'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
