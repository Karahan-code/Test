import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../i18n';
import { playClick } from '../sound';
import { IconMoon, IconSun, IconVolume, IconVolumeMute } from './Icons';

/** Popover menu anchored to a trigger. items: [{label, icon, onClick, danger, divider}] */
export function Menu({ trigger, items, align = 'right', title }) {
  const { c } = useApp();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btn = useRef(null);
  const panel = useRef(null);

  const toggle = (e) => {
    e.stopPropagation();
    playClick();
    setOpen((o) => !o);
  };

  useLayoutEffect(() => {
    if (!open || !btn.current || !panel.current) return;
    const r = btn.current.getBoundingClientRect();
    const pw = panel.current.offsetWidth;
    const ph = panel.current.offsetHeight;
    let left = align === 'right' ? r.right - pw : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
    let top = r.bottom + 6;
    if (top + ph > window.innerHeight - 8) top = Math.max(8, r.top - ph - 6);
    setPos({ top, left });
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (panel.current?.contains(e.target) || btn.current?.contains(e.target)) return;
      setOpen(false);
    };
    const key = (e) => e.key === 'Escape' && setOpen(false);
    const blur = () => setOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', key);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', key);
      window.removeEventListener('blur', blur);
    };
  }, [open]);

  return (
    <>
      <span ref={btn} onClick={toggle} className="inline-flex no-drag" title={title}>
        {trigger}
      </span>
      {open &&
        createPortal(
          <div
            ref={panel}
            style={{ top: pos.top, left: pos.left }}
            className={`pop fixed z-[90] min-w-[220px] rounded-xl border py-1.5 ${c.menu}`}
          >
            {items
              .filter(Boolean)
              .map((it, i) =>
                it.divider ? (
                  <div key={i} className={`my-1.5 border-t ${c.border}`} />
                ) : (
                  <button
                    key={i}
                    onClick={(e) => {
                      e.stopPropagation();
                      playClick();
                      setOpen(false);
                      it.onClick?.();
                    }}
                    className={`flex w-full items-center gap-3 px-3.5 py-2 text-left text-sm ${c.menuHover} ${
                      it.danger ? c.dangerText : c.text
                    } ${it.active ? 'font-semibold' : ''}`}
                  >
                    {it.icon && <span className="opacity-80">{it.icon}</span>}
                    <span className="flex-1 truncate">{it.label}</span>
                    {it.hint && <span className={`text-xs ${c.sub}`}>{it.hint}</span>}
                  </button>
                )
              )}
          </div>,
          document.body
        )}
    </>
  );
}

export function Modal({ title, children, onClose, width = 'max-w-md', footer }) {
  const { c, t } = useApp();
  useEffect(() => {
    const key = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return createPortal(
    <div
      className={`fixed inset-0 z-[80] flex items-center justify-center p-4 ${c.overlay}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div
        data-modal="1"
        className={`pop flex max-h-[90vh] w-full flex-col rounded-2xl border ${width} ${c.card} ${c.border} ${c.text} shadow-2xl`}
      >
        {title && (
          <div className={`flex items-center justify-between border-b px-6 py-4 ${c.border}`}>
            <h2 className="truncate pr-3 text-lg font-semibold">{title}</h2>
            <button onClick={onClose} className={`rounded-full p-1.5 ${c.ghostBtn}`} title={t('close')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        )}
        <div className="selectable flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className={`flex justify-end gap-3 border-t px-6 py-4 ${c.border}`}>{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function Btn({ kind = 'primary', className = '', onClick, children, ...rest }) {
  const { c } = useApp();
  const styles = {
    primary: c.primaryBtn,
    outline: `border ${c.outlineBtn}`,
    ghost: c.ghostBtn,
    danger: c.dangerBtn,
  }[kind];
  return (
    <button
      {...rest}
      onClick={(e) => {
        if (!rest.disabled) playClick();
        onClick?.(e);
      }}
      className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}
    >
      {children}
    </button>
  );
}

export function ConfirmModal({ title, message, confirmLabel, danger = true, onConfirm, onClose }) {
  const { t } = useApp();
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn
            kind={danger ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {confirmLabel || t('ok')}
          </Btn>
        </>
      }
    >
      <p className="text-sm leading-relaxed">{message}</p>
    </Modal>
  );
}

export function PromptModal({ title, label, initial = '', confirmLabel, onSubmit, onClose }) {
  const { c, t } = useApp();
  const [val, setVal] = useState(initial);
  const submit = () => {
    if (!val.trim()) return;
    onSubmit(val.trim());
    onClose();
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn onClick={submit} disabled={!val.trim()}>
            {confirmLabel || t('save')}
          </Btn>
        </>
      }
    >
      <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{label}</label>
      <input
        autoFocus
        value={val}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        onFocus={(e) => e.target.select()}
        className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`}
      />
    </Modal>
  );
}

/** Icon toggles shown in headers: Language (EN / TR) · Sound (🔊/🔇) · Theme (☀️/🌙). */
export function TopControls() {
  const { c, t, themeName, lang, settings, toggleTheme, toggleLang, toggleSound } = useApp();
  const soundOn = settings?.soundEnabled !== false;

  return (
    <div className="no-drag flex items-center gap-2">
      <button
        onClick={() => {
          playClick();
          toggleLang();
        }}
        title={t('switchLang')}
        className={`flex h-9 items-center rounded-full border px-3 text-xs font-bold tracking-wide ${c.outlineBtn}`}
      >
        <span className={lang === 'en' ? c.primaryText : c.sub}>EN</span>
        <span className={`mx-1 ${c.sub}`}>/</span>
        <span className={lang === 'tr' ? c.primaryText : c.sub}>TR</span>
      </button>
      <button
        onClick={() => {
          toggleSound();
          if (!soundOn) setTimeout(() => playClick(), 25);
        }}
        title={soundOn ? t('muteSound') : t('unmuteSound')}
        className={`flex h-9 w-9 items-center justify-center rounded-full border ${
          soundOn ? c.outlineBtn : `${c.outlineBtn} opacity-55`
        }`}
      >
        {soundOn ? <IconVolume size={15} /> : <IconVolumeMute size={15} />}
      </button>
      <button
        onClick={() => {
          playClick();
          toggleTheme();
        }}
        title={themeName === 'dark' ? t('switchToLight') : t('switchToDark')}
        className={`flex h-9 w-9 items-center justify-center rounded-full border ${c.outlineBtn}`}
      >
        {themeName === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />}
      </button>
    </div>
  );
}
