import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../i18n';
import { IconX } from './Icons';

/** Click-to-zoom lightbox for attached question & option images. */
export function ImageLightbox({ src, alt = '', onClose }) {
  const { c, t } = useApp();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!src) return null;
  return createPortal(
    <div
      data-modal="1"
      onClick={onClose}
      className={`fixed inset-0 z-[110] flex items-center justify-center p-6 ${c.overlay}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`pop relative max-h-[92vh] max-w-[92vw] overflow-hidden rounded-2xl border p-3 shadow-2xl ${c.card} ${c.border}`}
      >
        <button
          type="button"
          onClick={onClose}
          title={t('close')}
          className={`absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border ${c.card} ${c.outlineBtn}`}
        >
          <IconX size={16} />
        </button>
        <img src={src} alt={alt} className="max-h-[84vh] max-w-[86vw] rounded-xl object-contain" />
      </div>
    </div>,
    document.body
  );
}
