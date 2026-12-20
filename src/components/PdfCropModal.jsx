import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconCrop,
  IconFolderOpen,
  IconTrash,
  IconZoomIn,
  IconZoomOut,
} from './Icons';
import { playClick, playComplete } from '../sound';

/**
 * Source PDF Page Preview & Interactive Region Crop Modal:
 * Renders the question's source PDF page offline via MuPDF, lets the user navigate pages / zoom,
 * relink a missing/moved PDF, drag-select any region, and attach the cropped PNG/WebP image
 * directly to the Question stem or any Option A–E.
 */
export function PdfCropModal({
  filePath: initialFilePath = '',
  pdfFile = null,
  initialPageIndex = 0,
  question,
  onRelinkPdf,
  onAttachImage, // (target: 'question' | number, dataUrl: string)
  onRemoveImage, // (target: 'question' | number)
  onClose,
}) {
  const { api, c, t, toast } = useApp();
  const [filePath, setFilePath] = useState(initialFilePath || '');
  const [pageIndex, setPageIndex] = useState(Math.max(0, Number(initialPageIndex) || 0));
  const [pageCount, setPageCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [imgSrc, setImgSrc] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [target, setTarget] = useState('question'); // 'question' | 0..4
  const [sel, setSel] = useState(null); // { x, y, w, h } normalized [0..1]
  const [dragging, setDragging] = useState(false);
  const startPt = useRef(null);
  const imgRef = useRef(null);

  const loadPage = useCallback(
    async (pIdx, pathOverride) => {
      const activePath = pathOverride !== undefined ? pathOverride : filePath;
      if (!pdfFile && !activePath) {
        setImgSrc('');
        setError('missing_pdf');
        return;
      }
      setLoading(true);
      setError('');
      setSel(null);
      try {
        let payload;
        if (pdfFile) {
          const buf = await pdfFile.arrayBuffer();
          payload = { data: buf, pageIndex: pIdx, scale: 2.0 };
        } else {
          payload = { filePath: activePath, pageIndex: pIdx, scale: 2.0 };
        }
        const res = await api.renderPdfPage(payload);
        if (!res?.ok) {
          setImgSrc('');
          setError(res?.error === 'file_not_found' ? 'missing_pdf' : String(res?.error || 'render_error'));
        } else {
          setImgSrc(res.dataUrl);
          setPageCount(res.pageCount || 1);
          setPageIndex(res.pageIndex ?? pIdx);
        }
      } catch (err) {
        setImgSrc('');
        setError(String(err.message || err));
      } finally {
        setLoading(false);
      }
    },
    [api, filePath, pdfFile]
  );

  useEffect(() => {
    loadPage(pageIndex);
  }, [pageIndex, filePath, loadPage]);

  const pickPdf = async () => {
    playClick();
    const res = await api.pickPdfFile?.();
    if (res?.ok && res.filePath) {
      setFilePath(res.filePath);
      onRelinkPdf?.(res.filePath);
      loadPage(pageIndex, res.filePath);
    }
  };

  const getNormPoint = (e) => {
    const el = imgRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    };
  };

  const onMouseDown = (e) => {
    if (e.button !== 0 || !imgSrc) return;
    e.preventDefault();
    const pt = getNormPoint(e);
    if (!pt) return;
    startPt.current = pt;
    setDragging(true);
    setSel({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const onMouseMove = (e) => {
    if (!dragging || !startPt.current) return;
    const pt = getNormPoint(e);
    if (!pt) return;
    const x = Math.min(startPt.current.x, pt.x);
    const y = Math.min(startPt.current.y, pt.y);
    const w = Math.abs(pt.x - startPt.current.x);
    const h = Math.abs(pt.y - startPt.current.y);
    setSel({ x, y, w, h });
  };

  const onMouseUp = () => {
    if (!dragging) return;
    setDragging(false);
    setSel((cur) => (cur && cur.w > 0.015 && cur.h > 0.015 ? cur : null));
  };

  const cropAndAttach = () => {
    if (!sel || !imgRef.current) return;
    const img = imgRef.current;
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    if (!nw || !nh) return;

    const sx = Math.round(sel.x * nw);
    const sy = Math.round(sel.y * nh);
    const sw = Math.max(8, Math.round(sel.w * nw));
    const sh = Math.max(8, Math.round(sel.h * nh));

    const maxOutW = target === 'question' ? 960 : 520;
    const scaleDown = sw > maxOutW ? maxOutW / sw : 1;
    const outW = Math.max(8, Math.round(sw * scaleDown));
    const outH = Math.max(8, Math.round(sh * scaleDown));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

    let dataUrl = '';
    try {
      dataUrl = canvas.toDataURL('image/webp', 0.88);
      if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/png');
    } catch {
      dataUrl = canvas.toDataURL('image/png');
    }

    onAttachImage?.(target, dataUrl);
    playComplete();
    toast(t('imageAttached'));
    setSel(null);
  };

  const hasCurrentTargetImage =
    target === 'question'
      ? !!question?.questionImage
      : !!question?.optionImages?.[target];

  const targets = [
    { id: 'question', label: t('questionImageTarget'), has: !!question?.questionImage },
    ...(question?.options || []).map((o, idx) => ({
      id: idx,
      label: t('optionImageTarget', { k: o.key }),
      has: !!question?.optionImages?.[idx],
    })),
  ];

  return (
    <Modal
      title={t('pdfCropTitle')}
      width="max-w-5xl"
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {targets.map((tg) => {
              const active = target === tg.id;
              return (
                <button
                  key={String(tg.id)}
                  type="button"
                  onClick={() => {
                    playClick();
                    setTarget(tg.id);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active ? c.primaryBtn : c.outlineBtn
                  }`}
                >
                  {tg.has && <IconCheck size={12} className={active ? 'text-[#FFFFFF]' : c.correctText} />}
                  {tg.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            {hasCurrentTargetImage && (
              <Btn
                kind="outline"
                className={`!px-3.5 !py-1.5 text-xs ${c.dangerText}`}
                onClick={() => {
                  onRemoveImage?.(target);
                  toast(t('imageRemoved'));
                }}
              >
                <IconTrash size={14} /> {t('removeImage')}
              </Btn>
            )}
            <Btn className="!px-4 !py-1.5 text-xs" disabled={!sel} onClick={cropAndAttach}>
              <IconCrop size={14} /> {t('cropAndAttach')}
            </Btn>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Top PDF navigation & zoom bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={pageIndex <= 0 || loading}
              onClick={() => {
                playClick();
                setPageIndex((p) => Math.max(0, p - 1));
              }}
              className={`flex h-8 w-8 items-center justify-center rounded-full border disabled:opacity-30 ${c.outlineBtn}`}
            >
              <IconArrowLeft size={14} />
            </button>
            <span className={`text-xs font-semibold tabular-nums ${c.text}`}>
              {pageCount > 0 ? t('pdfPageOf', { cur: pageIndex + 1, tot: pageCount }) : '—'}
            </span>
            <button
              type="button"
              disabled={pageCount > 0 && pageIndex >= pageCount - 1 || loading}
              onClick={() => {
                playClick();
                setPageIndex((p) => p + 1);
              }}
              className={`flex h-8 w-8 items-center justify-center rounded-full border disabled:opacity-30 ${c.outlineBtn}`}
            >
              <IconArrowRight size={14} />
            </button>
          </div>

          <p className={`text-xs ${c.sub}`}>{t('pdfCropHint')}</p>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.2) * 10) / 10))}
              className={`flex h-8 w-8 items-center justify-center rounded-full border ${c.outlineBtn}`}
              title="-"
            >
              <IconZoomOut size={14} />
            </button>
            <span className={`w-12 text-center text-xs font-semibold tabular-nums ${c.sub}`}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.2) * 10) / 10))}
              className={`flex h-8 w-8 items-center justify-center rounded-full border ${c.outlineBtn}`}
              title="+"
            >
              <IconZoomIn size={14} />
            </button>
            {!pdfFile && (
              <Btn kind="outline" className="ml-2 !px-3 !py-1 text-xs" onClick={pickPdf}>
                <IconFolderOpen size={14} /> {t('selectSourcePdf')}
              </Btn>
            )}
          </div>
        </div>

        {/* Rendered PDF Page Canvas with Drag Selection */}
        <div
          className={`relative flex max-h-[58vh] min-h-[340px] items-start justify-center overflow-auto rounded-2xl border p-4 ${c.bg} ${c.border}`}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp}
        >
          {loading ? (
            <div className="flex flex-col items-center gap-3 py-24">
              <div className={`h-7 w-7 rounded-full border-2 spin ${c.border} ${c.spinnerTop}`} />
              <span className={`text-xs ${c.sub}`}>{t('loading')}</span>
            </div>
          ) : error === 'missing_pdf' ? (
            <div className="flex flex-col items-center gap-3 py-20 text-center">
              <p className={`max-w-sm text-sm ${c.sub}`}>{t('sourcePdfMissingMsg')}</p>
              <Btn onClick={pickPdf}>
                <IconFolderOpen size={15} /> {t('selectSourcePdf')}
              </Btn>
            </div>
          ) : error ? (
            <div className={`py-20 text-sm ${c.wrongText}`}>{error}</div>
          ) : imgSrc ? (
            <div
              className="relative inline-block cursor-crosshair select-none shadow-xl"
              style={{ width: `${Math.round(680 * zoom)}px` }}
              onMouseDown={onMouseDown}
            >
              <img
                ref={imgRef}
                src={imgSrc}
                alt="PDF Page"
                draggable="false"
                className="block h-auto w-full rounded-lg bg-[#FFFFFF]"
              />
              {sel && sel.w > 0.005 && sel.h > 0.005 && (
                <div
                  style={{
                    left: `${sel.x * 100}%`,
                    top: `${sel.y * 100}%`,
                    width: `${sel.w * 100}%`,
                    height: `${sel.h * 100}%`,
                    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.45)',
                    borderColor: '#4285F4',
                  }}
                  className="pointer-events-none absolute border-2 bg-[#4285F41A]"
                />
              )}
            </div>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
