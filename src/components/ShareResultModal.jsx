import { useEffect, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconCheck, IconCopy, IconDownload, IconMoon, IconSun } from './Icons';
import { fmt2, formatDate, formatDuration } from '../utils';
import { playClick, playComplete } from '../sound';

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const s = String(text || '');
  if (ctx.measureText(s).width <= maxWidth) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

export function ShareResultModal({ result, folderPath = '', onClose }) {
  const { c, t, lang, themeName, scoring, api, toast } = useApp();
  const [cardTheme, setCardTheme] = useState(() => (themeName === 'light' ? 'light' : 'dark'));
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef(null);
  const logoRef = useRef(null);
  const [logoReady, setLogoReady] = useState(false);

  const { attempt, testName } = result;
  const maxScore = attempt.maxScore ?? scoring.maxScore ?? 100;
  const penaltyRule = attempt.penaltyRule ?? scoring.penaltyRule ?? 4;
  const liveNet = penaltyRule > 0 ? attempt.correct - attempt.wrong / penaltyRule : attempt.correct;
  const liveScore = attempt.total ? Math.max(0, (liveNet / attempt.total) * maxScore) : 0;
  const answered = (attempt.correct || 0) + (attempt.wrong || 0);
  const accuracy = answered > 0 ? Math.round((attempt.correct / answered) * 100) : 0;

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      logoRef.current = img;
      setLogoReady(true);
    };
    img.onerror = () => setLogoReady(false);
    img.src = './icon.png';
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const W = 1200;
    const H = 675;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dark = cardTheme === 'dark';
    const pal = dark
      ? {
          bg: '#131314',
          card: '#1E1F22',
          border: '#2D2F33',
          text: '#E8EAED',
          sub: '#9AA0A6',
          blue: '#4285F4',
          blueFill: '#14233B',
          blueBorder: '#243B5E',
          green: '#34A853',
          greenFill: '#132218',
          greenBorder: '#1F4D2E',
          red: '#EA4335',
          redFill: '#261517',
          redBorder: '#5B2326',
          pillBg: '#26282C',
        }
      : {
          bg: '#F8F9FA',
          card: '#FFFFFF',
          border: '#DADCE0',
          text: '#202124',
          sub: '#5F6368',
          blue: '#1A73E8',
          blueFill: '#E8F0FE',
          blueBorder: '#AECBFA',
          green: '#1E8E3E',
          greenFill: '#E6F4EA',
          greenBorder: '#B7DFC4',
          red: '#D93025',
          redFill: '#FCE8E6',
          redBorder: '#F5C2BE',
          pillBg: '#F1F3F4',
        };

    // Canvas backdrop
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);

    // Subtle radial corner glows
    const g1 = ctx.createRadialGradient(180, 100, 10, 180, 100, 420);
    g1.addColorStop(0, dark ? 'rgba(66,133,244,0.18)' : 'rgba(26,115,232,0.10)');
    g1.addColorStop(1, 'rgba(66,133,244,0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);

    const g2 = ctx.createRadialGradient(1040, 580, 10, 1040, 580, 380);
    g2.addColorStop(0, dark ? 'rgba(52,168,83,0.15)' : 'rgba(30,142,62,0.09)');
    g2.addColorStop(1, 'rgba(52,168,83,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);

    // Main Card Container
    roundRect(ctx, 48, 44, W - 96, H - 88, 28);
    ctx.fillStyle = pal.card;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = pal.border;
    ctx.stroke();

    // Top-accent blue stripe
    roundRect(ctx, 48, 44, W - 96, 6, 4);
    ctx.fillStyle = pal.blue;
    ctx.fill();

    const fontStack = '"Segoe UI", system-ui, -apple-system, sans-serif';

    // Top Row: App Brand + Date & Mode pill
    if (logoRef.current) {
      ctx.drawImage(logoRef.current, 92, 84, 44, 44);
    } else {
      roundRect(ctx, 92, 84, 44, 44, 12);
      ctx.fillStyle = pal.blue;
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 22px ${fontStack}`;
      ctx.fillText('T', 107, 114);
    }

    ctx.fillStyle = pal.text;
    ctx.font = `800 26px ${fontStack}`;
    ctx.fillText('Test', 148, 115);

    const modeLabel = attempt.mode === 'exam' ? t('examMode') : t('studyMode');
    const dateLabel = formatDate(attempt.date || new Date().toISOString(), lang);
    const metaRight = `${modeLabel} · ${dateLabel}`;
    ctx.font = `600 18px ${fontStack}`;
    const metaW = ctx.measureText(metaRight).width + 36;
    roundRect(ctx, W - 92 - metaW, 88, metaW, 38, 19);
    ctx.fillStyle = pal.pillBg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = pal.sub;
    ctx.fillText(metaRight, W - 92 - metaW + 18, 113);

    // Folder breadcrumb & Test Title
    let curY = 178;
    if (folderPath) {
      ctx.fillStyle = pal.sub;
      ctx.font = `600 20px ${fontStack}`;
      ctx.fillText(truncateText(ctx, folderPath, W - 184), 92, curY);
      curY += 42;
    } else {
      curY += 10;
    }
    ctx.fillStyle = pal.text;
    ctx.font = `800 36px ${fontStack}`;
    ctx.fillText(truncateText(ctx, testName || 'Test', W - 184), 92, curY);

    // Hero Score Box + Net / Accuracy Box
    const heroY = curY + 34;
    const heroH = 170;

    // Score Box (left)
    roundRect(ctx, 92, heroY, 470, heroH, 22);
    ctx.fillStyle = pal.blueFill;
    ctx.fill();
    ctx.strokeStyle = pal.blueBorder;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = pal.sub;
    ctx.font = `700 16px ${fontStack}`;
    ctx.fillText(t('scoreOf100', { max: maxScore }).toUpperCase(), 124, heroY + 42);

    ctx.fillStyle = pal.blue;
    ctx.font = `800 78px ${fontStack}`;
    ctx.fillText(fmt2(liveScore), 124, heroY + 130);

    // Net & Accuracy Box (right)
    roundRect(ctx, 586, heroY, 522, heroH, 22);
    ctx.fillStyle = pal.bg;
    ctx.fill();
    ctx.strokeStyle = pal.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = pal.sub;
    ctx.font = `700 15px ${fontStack}`;
    ctx.fillText(t('netScore').toUpperCase(), 622, heroY + 44);
    ctx.fillStyle = pal.text;
    ctx.font = `800 48px ${fontStack}`;
    ctx.fillText(fmt2(liveNet), 622, heroY + 106);
    ctx.fillStyle = pal.sub;
    ctx.font = `500 16px ${fontStack}`;
    ctx.fillText(`${attempt.total} ${t('questionsWord')}`, 622, heroY + 140);

    // Vertical divider
    ctx.fillStyle = pal.border;
    ctx.fillRect(848, heroY + 26, 1.5, heroH - 52);

    ctx.fillStyle = pal.sub;
    ctx.font = `700 15px ${fontStack}`;
    ctx.fillText(t('accuracy').toUpperCase(), 882, heroY + 44);
    ctx.fillStyle = pal.green;
    ctx.font = `800 48px ${fontStack}`;
    ctx.fillText(`${accuracy}%`, 882, heroY + 106);
    ctx.fillStyle = pal.sub;
    ctx.font = `500 16px ${fontStack}`;
    ctx.fillText(`${t('duration')} ${formatDuration(attempt.durationSec || 0)}`, 882, heroY + 140);

    // 3 Metric Pills (Correct / Wrong / Blank)
    const pillY = heroY + heroH + 24;
    const pillW = 324;
    const pillH = 74;
    const pills = [
      { label: t('totalCorrect'), val: String(attempt.correct || 0), fg: pal.green, bg: pal.greenFill, bd: pal.greenBorder },
      { label: t('totalWrong'), val: String(attempt.wrong || 0), fg: pal.red, bg: pal.redFill, bd: pal.redBorder },
      { label: t('totalBlank'), val: String(attempt.blank || 0), fg: pal.sub, bg: pal.bg, bd: pal.border },
    ];
    pills.forEach((p, idx) => {
      const px = 92 + idx * (pillW + 22);
      roundRect(ctx, px, pillY, pillW, pillH, 18);
      ctx.fillStyle = p.bg;
      ctx.fill();
      ctx.strokeStyle = p.bd;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = pal.sub;
      ctx.font = `600 16px ${fontStack}`;
      ctx.fillText(p.label, px + 24, pillY + 44);

      ctx.fillStyle = p.fg;
      ctx.font = `800 32px ${fontStack}`;
      const vw = ctx.measureText(p.val).width;
      ctx.fillText(p.val, px + pillW - 24 - vw, pillY + 48);
    });

    // Footer branding bar
    ctx.fillStyle = pal.sub;
    ctx.font = `600 16px ${fontStack}`;
    ctx.fillText('karahan-code.github.io/Test', 92, H - 72);
    const ruleText =
      penaltyRule > 0 ? `${penaltyRule}Y = 1D` : t('noPenaltyShort');
    const rw = ctx.measureText(ruleText).width;
    ctx.fillText(ruleText, W - 92 - rw, H - 72);
  }, [cardTheme, logoReady, attempt, testName, folderPath, liveNet, liveScore, maxScore, penaltyRule, accuracy, lang, t]);

  const getPngDataUrl = () => canvasRef.current?.toDataURL('image/png') || '';

  const copyPng = async () => {
    const dataUrl = getPngDataUrl();
    if (!dataUrl) return;
    setBusy(true);
    try {
      const r = await api.writeClipboardPng?.(dataUrl);
      if (r?.ok) {
        playComplete();
        setCopied(true);
        toast(t('shareCopiedPng'));
        setTimeout(() => setCopied(false), 2200);
      } else if (navigator.clipboard && window.ClipboardItem) {
        const blob = await (await fetch(dataUrl)).blob();
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        playComplete();
        setCopied(true);
        toast(t('shareCopiedPng'));
        setTimeout(() => setCopied(false), 2200);
      } else {
        toast(t('copyFailed'));
      }
    } catch {
      toast(t('copyFailed'));
    } finally {
      setBusy(false);
    }
  };

  const savePng = async () => {
    const dataUrl = getPngDataUrl();
    if (!dataUrl) return;
    setBusy(true);
    try {
      const safeSlug = String(testName || 'test')
        .replace(/[^a-z0-9çğıöşü\-_ ]/gi, '')
        .trim()
        .slice(0, 48) || 'test-sonuc';
      const defaultName = `${safeSlug}-${fmt2(liveScore)}.png`;
      if (api.savePngFile) {
        const r = await api.savePngFile({ dataUrl, defaultName });
        if (r?.ok) {
          playComplete();
          toast(t('shareSavedPng'));
        }
      } else {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = defaultName;
        a.click();
        playComplete();
        toast(t('shareSavedPng'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      onClose={onClose}
      title={t('shareResultTitle')}
      width="max-w-3xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className={`inline-flex rounded-full border p-0.5 ${c.border}`}>
            <button
              type="button"
              onClick={() => {
                playClick();
                setCardTheme('dark');
              }}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                cardTheme === 'dark' ? `${c.primaryBg} text-[#FFFFFF]` : c.sub
              }`}
            >
              <IconMoon size={12} /> {t('darkMode')}
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                setCardTheme('light');
              }}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                cardTheme === 'light' ? `${c.primaryBg} text-[#FFFFFF]` : c.sub
              }`}
            >
              <IconSun size={12} /> {t('lightMode')}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Btn kind="outline" disabled={busy} onClick={copyPng}>
              {copied ? <IconCheck size={15} className={c.correctText} /> : <IconCopy size={15} />}
              {copied ? t('copied') : t('shareCopyClipboard')}
            </Btn>
            <Btn kind="primary" disabled={busy} onClick={savePng}>
              <IconDownload size={15} /> {t('shareSavePng')}
            </Btn>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <div className={`overflow-hidden rounded-2xl border ${c.border}`}>
          <canvas ref={canvasRef} className="block w-full h-auto" />
        </div>
      </div>
    </Modal>
  );
}
