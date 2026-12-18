import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../i18n';
import { isFreeTier } from '../aiProviders';
import { IconCheck, IconChevronDown, IconPencil, IconRefresh, IconSearch, IconX } from './Icons';

export function TierBadge({ tier }) {
  const { c, t } = useApp();
  if (!tier) return null;
  const label =
    tier === 'free'
      ? t('badgeFree')
      : tier === 'free_limited'
        ? t('badgeFreeLimited')
        : tier === 'local'
          ? t('badgeFreeLocal')
          : t('badgePaid');
  const cls = isFreeTier(tier) ? c.badgeFree : c.badgePaid;
  return <span className={`flex-none rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-tight ${cls}`}>{label}</span>;
}

export function CapBadge({ capability }) {
  const { c, t } = useApp();
  if (!capability) return null;
  const isPdf = capability === 'pdf';
  return (
    <span
      className={`flex-none rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-tight ${
        isPdf ? c.badgePdf : c.badgeText
      }`}
    >
      {isPdf ? t('badgePdf') : t('badgeText')}
    </span>
  );
}

export function ModelSelector({ providerId, models, value, onChange, onRefresh, refreshing }) {
  const { c, t } = useApp();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [freeOnly, setFreeOnly] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 400, maxHeight: 360 });

  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const searchRef = useRef(null);
  const customRef = useRef(null);

  // Reset search/custom state when switching providers
  useEffect(() => {
    setOpen(false);
    setQuery('');
    setFreeOnly(false);
    setCustomMode(false);
  }, [providerId]);

  const selectedMeta = useMemo(() => models.find((m) => m.id === value) || null, [models, value]);
  const hasFree = useMemo(() => models.some((m) => isFreeTier(m.tier)), [models]);
  const hasPaid = useMemo(() => models.some((m) => !isFreeTier(m.tier)), [models]);
  const hasMixedTiers = hasFree && hasPaid;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return models.filter((m) => {
      if (freeOnly && !isFreeTier(m.tier)) return false;
      if (!q) return true;
      return m.id.toLowerCase().includes(q) || (m.name && m.name.toLowerCase().includes(q));
    });
  }, [models, query, freeOnly]);

  const freeGroup = useMemo(() => filtered.filter((m) => isFreeTier(m.tier)), [filtered]);
  const paidGroup = useMemo(() => filtered.filter((m) => !isFreeTier(m.tier)), [filtered]);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const place = () => {
      const r = triggerRef.current.getBoundingClientRect();
      const width = Math.max(r.width, 420);
      const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
      const spaceBelow = window.innerHeight - r.bottom - 16;
      const spaceAbove = r.top - 52;
      const openUp = spaceBelow < 260 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(200, Math.min(380, openUp ? spaceAbove : spaceBelow));
      const actualH = Math.min(maxHeight, panelRef.current?.offsetHeight || maxHeight);
      const top = openUp ? Math.max(48, r.top - actualH - 6) : r.bottom + 6;
      setPos({ top, left, width, maxHeight });
    };
    place();
    requestAnimationFrame(() => searchRef.current?.focus());
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, filtered.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const pickModel = (id) => {
    setCustomMode(false);
    onChange(id);
    setOpen(false);
  };

  const activateCustom = () => {
    setCustomMode(true);
    setOpen(false);
    requestAnimationFrame(() => customRef.current?.focus());
  };

  const renderRow = (m) => {
    const active = m.id === value && !customMode;
    return (
      <button
        key={m.id}
        type="button"
        onClick={() => pickModel(m.id)}
        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors ${
          active ? c.sideActive : c.menuHover
        } ${c.text}`}
      >
        <span className={`flex h-4 w-4 flex-none items-center justify-center ${active ? c.primaryText : 'opacity-0'}`}>
          <IconCheck size={14} />
        </span>
        <span className="min-w-0 flex-1 truncate font-medium" title={m.id}>
          {m.id}
        </span>
        <div className="flex flex-none items-center gap-1">
          <TierBadge tier={m.tier} />
          <CapBadge capability={m.capability} />
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm outline-none transition-colors ${c.input} ${
            open ? c.primaryBorder : ''
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className={`min-w-0 truncate ${value ? c.text : c.sub}`}>
              {value || t('selectModel')}
            </span>
            {selectedMeta && (
              <div className="flex flex-none items-center gap-1">
                <TierBadge tier={selectedMeta.tier} />
                <CapBadge capability={selectedMeta.capability} />
              </div>
            )}
          </div>
          <IconChevronDown size={16} className={`flex-none transition-transform ${c.sub} ${open ? 'rotate-180' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          title={t('refreshModels')}
          className={`flex h-[42px] w-[42px] flex-none items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${c.outlineBtn}`}
        >
          <IconRefresh size={16} className={refreshing ? 'spin' : ''} />
        </button>
      </div>

      {customMode && (
        <div className="flex items-center gap-2">
          <input
            ref={customRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={t('customModelPlaceholder')}
            autoComplete="off"
            spellCheck={false}
            className={`w-full rounded-xl border px-3.5 py-2 text-sm outline-none ${c.input}`}
          />
          <button
            type="button"
            onClick={() => setCustomMode(false)}
            title={t('close')}
            className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl border ${c.outlineBtn}`}
          >
            <IconX size={15} />
          </button>
        </div>
      )}

      {open &&
        createPortal(
          <div
            ref={panelRef}
            style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxHeight }}
            className={`pop fixed z-[95] flex flex-col overflow-hidden rounded-2xl border ${c.menu}`}
          >
            {/* Search & Free-only filter bar */}
            <div className={`flex items-center gap-2 border-b p-2.5 ${c.border}`}>
              <div className="relative min-w-0 flex-1">
                <IconSearch size={14} className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 ${c.sub}`} />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('filterModels')}
                  className={`w-full rounded-lg border py-1.5 pl-8 pr-7 text-xs outline-none ${c.input}`}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 ${c.ghostBtn}`}
                  >
                    <IconX size={12} />
                  </button>
                )}
              </div>
              {hasMixedTiers && (
                <button
                  type="button"
                  onClick={() => setFreeOnly((f) => !f)}
                  className={`flex-none rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    freeOnly ? c.badgeFree : `${c.border} ${c.sub}`
                  }`}
                >
                  {t('freeOnly')}
                </button>
              )}
            </div>

            {/* Grouped model list */}
            <div className="flex-1 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <div className={`px-4 py-6 text-center text-xs ${c.sub}`}>
                  {providerId === 'ollama' && models.length === 0 ? t('ollamaNoModels') : t('noModelsMatch')}
                </div>
              ) : (
                <>
                  {freeGroup.length > 0 && (
                    <div>
                      <div className={`px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider ${c.correctText}`}>
                        {providerId === 'ollama' ? t('localModels') : t('freeModels')} ({freeGroup.length})
                      </div>
                      {freeGroup.map(renderRow)}
                    </div>
                  )}
                  {paidGroup.length > 0 && (
                    <div className={freeGroup.length > 0 ? `mt-1 border-t pt-1 ${c.border}` : ''}>
                      <div className={`px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider ${c.sub}`}>
                        {t('paidModels')} ({paidGroup.length})
                      </div>
                      {paidGroup.map(renderRow)}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Custom model ID option pinned at bottom */}
            <div className={`border-t p-1.5 ${c.border}`}>
              <button
                type="button"
                onClick={activateCustom}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium ${c.menuHover} ${c.primaryText}`}
              >
                <IconPencil size={13} />
                <span>{t('customModelOpt')}</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
