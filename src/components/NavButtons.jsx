import { useApp } from '../i18n';
import { IconArrowLeft, IconArrowRight } from './Icons';
import { playClick } from '../sound';

/**
 * Compact circular browser-style Back (←) & Forward (→) history buttons
 * placed cleanly beside the page title / breadcrumb in top headers.
 */
export function NavButtons({ nav }) {
  const { c, t } = useApp();
  if (!nav) return null;
  const { canBack, canForward, goBack, goForward } = nav;

  return (
    <div className="flex flex-none items-center gap-1 pt-0.5">
      <button
        type="button"
        disabled={!canBack}
        onClick={() => {
          if (!canBack) return;
          playClick();
          goBack();
        }}
        title={`${t('navBack')} (Alt+←)`}
        aria-label={t('navBack')}
        className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${c.outlineBtn}`}
      >
        <IconArrowLeft size={15} />
      </button>
      <button
        type="button"
        disabled={!canForward}
        onClick={() => {
          if (!canForward) return;
          playClick();
          goForward();
        }}
        title={`${t('navForward')} (Alt+→)`}
        aria-label={t('navForward')}
        className={`flex h-8 w-8 items-center justify-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${c.outlineBtn}`}
      >
        <IconArrowRight size={15} />
      </button>
    </div>
  );
}
