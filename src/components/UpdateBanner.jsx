import { useApp } from '../i18n';
import { Btn } from './ui';
import { IconArrowUpCircle, IconCheck, IconDownload, IconX } from './Icons';

/**
 * Non-intrusive floating update banner for both Installed NSIS Setup (auto-download + restart)
 * and Portable builds (Download from GitHub ↗).
 */
export function UpdateBanner({ status, dismissed, onDismiss, onDownload, onInstall, onOpenGithub }) {
  const { c, t } = useApp();
  if (dismissed || !status) return null;
  if (!['available', 'downloading', 'downloaded'].includes(status.state)) return null;

  const isPortable = !!status.isPortable || !status.canAutoInstall;
  const ver = status.version || '';

  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-[95] w-full max-w-sm px-4">
      <div className={`pop pointer-events-auto rounded-2xl border p-4 shadow-2xl ${c.card} ${c.primaryBorder}`}>
        <div className="flex items-start gap-3">
          <div className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl ${c.selectedBox} ${c.primaryText}`}>
            {status.state === 'downloaded' ? <IconCheck size={18} /> : <IconArrowUpCircle size={18} />}
          </div>
          <div className="min-w-0 flex-1">
            <div className={`text-sm font-semibold ${c.text}`}>
              {status.state === 'downloaded'
                ? t('updateReadyTitle', { v: ver })
                : status.state === 'downloading'
                  ? t('updateDownloadingTitle', { pct: status.percent || 0 })
                  : t('updateAvailableTitle', { v: ver })}
            </div>
            {status.state === 'downloading' ? (
              <div className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${c.track}`}>
                <div
                  className={`h-full rounded-full transition-all duration-300 ${c.primaryBg}`}
                  style={{ width: `${Math.max(4, status.percent || 0)}%` }}
                />
              </div>
            ) : (
              <p className={`mt-0.5 line-clamp-2 text-xs ${c.sub}`}>
                {status.state === 'downloaded'
                  ? t('updateReadyDesc')
                  : isPortable
                    ? t('updatePortableDesc')
                    : t('updateAvailableDesc')}
              </p>
            )}
          </div>
          {status.state !== 'downloading' && (
            <button onClick={onDismiss} title={t('later')} className={`rounded-full p-1 ${c.ghostBtn}`}>
              <IconX size={15} />
            </button>
          )}
        </div>

        {status.state !== 'downloading' && (
          <div className="mt-3 flex items-center justify-end gap-2">
            <Btn kind="outline" className="!px-3 !py-1 text-xs" onClick={onDismiss}>
              {t('later')}
            </Btn>
            {status.state === 'downloaded' ? (
              <Btn className="!px-3.5 !py-1 text-xs" onClick={onInstall}>
                {t('restartAndInstall')}
              </Btn>
            ) : isPortable ? (
              <Btn className="!px-3.5 !py-1 text-xs" onClick={onOpenGithub}>
                <IconDownload size={13} /> {t('downloadFromGithub')}
              </Btn>
            ) : (
              <Btn className="!px-3.5 !py-1 text-xs" onClick={onDownload}>
                <IconDownload size={13} /> {t('downloadAndUpdate')}
              </Btn>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
