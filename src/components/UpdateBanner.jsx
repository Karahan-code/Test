import { useApp } from '../i18n';
import { Btn } from './ui';
import { IconArrowUpCircle, IconExternalLink, IconX } from './Icons';

/**
 * Non-intrusive floating update banner for BOTH Setup & Portable builds.
 * Primary CTA redirects users directly to https://karahan-code.github.io/Test/ via shell.openExternal
 * (no silent background installer downloads).
 */
export function UpdateBanner({ status, dismissed, onDismiss, onOpenWebsite }) {
  const { c, t } = useApp();
  if (dismissed || !status || status.state !== 'available') return null;

  const ver = status.version || '';

  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[95] w-full max-w-sm px-4">
      <div className={`pop pointer-events-auto rounded-2xl border p-4 shadow-2xl ${c.card} ${c.primaryBorder}`}>
        <div className="flex items-start gap-3">
          <div className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl ${c.selectedBox} ${c.primaryText}`}>
            <IconArrowUpCircle size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className={`text-sm font-semibold ${c.text}`}>
              {t('updateAvailableTitle', { v: ver })}
            </div>
            <p className={`mt-0.5 line-clamp-2 text-xs ${c.sub}`}>
              {t('updateWebsiteRedirectDesc')}
            </p>
          </div>
          <button onClick={onDismiss} title={t('later')} className={`rounded-full p-1 ${c.ghostBtn}`}>
            <IconX size={15} />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-end gap-2">
          <Btn kind="outline" className="!px-3 !py-1 text-xs" onClick={onDismiss}>
            {t('later')}
          </Btn>
          <Btn className="!px-3.5 !py-1 text-xs" onClick={onOpenWebsite}>
            <IconExternalLink size={13} /> {t('downloadFromWebsite')}
          </Btn>
        </div>
      </div>
    </div>
  );
}
