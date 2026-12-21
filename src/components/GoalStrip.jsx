import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Btn, Modal } from './ui';
import { IconCalendar, IconCheck, IconPencil, IconTarget, IconX } from './Icons';
import { playClick, playComplete } from '../sound';
import { computeTodaySolvedCount, toLocalDateKey } from '../utils';

function daysUntilDate(dateStr) {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d, 0, 0, 0, 0);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

/**
 * Optional sleek Exam Countdown & Daily Question Goal strip shown at the top of Home.
 * Toggleable ON/OFF in Settings > Appearance or via the quick hide button on the strip.
 */
export function GoalStrip() {
  const { db, c, t, settings, actions, themeName, toast } = useApp();
  const isDark = themeName === 'dark';

  const [editCountdown, setEditCountdown] = useState(false);
  const [editGoal, setEditGoal] = useState(false);

  const countdown = settings.examCountdown || { title: '', date: '' };
  const dailyGoal = Math.max(1, Number(settings.dailyGoal) || 50);
  const todaySolved = useMemo(
    () => computeTodaySolvedCount(db.tests, db.mixAttempts),
    [db.tests, db.mixAttempts]
  );

  const goalPct = Math.min(100, Math.round((todaySolved / dailyGoal) * 100));
  const goalHit = todaySolved >= dailyGoal;
  const daysLeft = daysUntilDate(countdown.date);

  // Subtle one-time chime per day when daily goal is reached
  const celebratedRef = useRef('');
  useEffect(() => {
    if (!goalHit) return;
    const todayKey = toLocalDateKey(new Date());
    const marker = `${todayKey}:${dailyGoal}`;
    if (celebratedRef.current === marker) return;
    try {
      if (sessionStorage.getItem('test-goal-chime') !== marker) {
        sessionStorage.setItem('test-goal-chime', marker);
        playComplete();
      }
    } catch {
      /* ignore */
    }
    celebratedRef.current = marker;
  }, [goalHit, dailyGoal]);

  if (settings.showGoalStrip === false) return null;

  const hideStrip = () => {
    playClick();
    actions.setSettings({ showGoalStrip: false });
    toast(t('goalStripHiddenToast'));
  };

  let countdownBadge = null;
  if (daysLeft !== null) {
    if (daysLeft > 0) {
      countdownBadge = (
        <span
          className={`flex-none rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
            daysLeft <= 7
              ? isDark
                ? 'border-[#5F4B1D] bg-[#2A2310] text-[#FDD663]'
                : 'border-[#FDE293] bg-[#FEF7E0] text-[#B06000]'
              : c.badgePdf
          }`}
        >
          {daysLeft === 1 ? t('daysLeft1') : t('daysLeft', { n: daysLeft })}
        </span>
      );
    } else if (daysLeft === 0) {
      countdownBadge = (
        <span className={`flex-none rounded-full border px-2.5 py-0.5 text-xs font-bold ${c.badgeFree}`}>
          {t('examToday')}
        </span>
      );
    } else {
      countdownBadge = (
        <span className={`flex-none rounded-full border px-2.5 py-0.5 text-xs font-medium ${c.badgeText}`}>
          {t('examPassed')}
        </span>
      );
    }
  }

  return (
    <div className="mb-5 flex items-stretch gap-3">
      <div className="grid flex-1 grid-cols-1 gap-3 md:grid-cols-2">
        {/* Exam Countdown Card */}
        <button
          type="button"
          onClick={() => {
            playClick();
            setEditCountdown(true);
          }}
          className={`group flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all duration-200 hover:-translate-y-0.5 ${c.card} ${c.border} ${c.borderHover}`}
        >
          <div
            className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl ${
              isDark ? 'bg-[#16233A] text-[#8AB4F8]' : 'bg-[#E8F0FE] text-[#1A73E8]'
            }`}
          >
            <IconCalendar size={17} />
          </div>
          <div className="min-w-0 flex-1">
            <div className={`text-[10px] font-semibold uppercase tracking-wider ${c.sub}`}>
              {t('examCountdownTitle')}
            </div>
            <div className="mt-0.5 flex items-center gap-2">
              <span className={`truncate text-sm font-semibold ${countdown.date ? c.text : c.sub}`}>
                {countdown.title || (countdown.date ? t('examCountdownDefault') : t('addExamDatePrompt'))}
              </span>
            </div>
          </div>
          {countdownBadge || (
            <span className={`rounded-full p-1.5 opacity-60 transition-opacity group-hover:opacity-100 ${c.sub}`}>
              <IconPencil size={13} />
            </span>
          )}
        </button>

        {/* Daily Question Goal Card */}
        <button
          type="button"
          onClick={() => {
            playClick();
            setEditGoal(true);
          }}
          className={`group flex items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-all duration-200 hover:-translate-y-0.5 ${
            goalHit ? c.correctBox : `${c.card} ${c.border} ${c.borderHover}`
          }`}
        >
          <div
            className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl ${
              goalHit
                ? `${c.correctBg} text-[#FFFFFF]`
                : isDark
                  ? 'bg-[#132218] text-[#34A853]'
                  : 'bg-[#E6F4EA] text-[#1E8E3E]'
            }`}
          >
            {goalHit ? <IconCheck size={17} /> : <IconTarget size={17} />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10px] font-semibold uppercase tracking-wider ${goalHit ? c.correctText : c.sub}`}>
                {goalHit ? t('dailyGoalHit') : t('dailyGoalTitle')}
              </span>
              <span className={`text-xs font-bold tabular-nums ${goalHit ? c.correctText : c.text}`}>
                {t('todayGoalProgress', { done: todaySolved, goal: dailyGoal })}
              </span>
            </div>
            <div className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${c.track}`}>
              <div
                style={{ width: `${goalPct}%` }}
                className={`h-full rounded-full transition-all duration-500 ${goalHit ? c.correctBg : c.primaryBg}`}
              />
            </div>
          </div>
          <span className={`rounded-full p-1.5 opacity-0 transition-opacity group-hover:opacity-100 ${c.sub}`}>
            <IconPencil size={13} />
          </span>
        </button>
      </div>

      {/* Subtle quick-hide button */}
      <button
        type="button"
        onClick={hideStrip}
        title={t('hideGoalStrip')}
        className={`flex w-8 flex-none items-center justify-center self-center rounded-full p-1.5 opacity-60 transition-opacity hover:opacity-100 ${c.ghostBtn}`}
      >
        <IconX size={15} />
      </button>

      {editCountdown && (
        <CountdownModal
          initial={countdown}
          onClose={() => setEditCountdown(false)}
          onSave={(next) => actions.setSettings({ examCountdown: next })}
        />
      )}

      {editGoal && (
        <DailyGoalModal
          initial={dailyGoal}
          onClose={() => setEditGoal(false)}
          onSave={(val) => actions.setSettings({ dailyGoal: val })}
        />
      )}
    </div>
  );
}

function CountdownModal({ initial, onSave, onClose }) {
  const { c, t } = useApp();
  const [title, setTitle] = useState(initial?.title || '');
  const [date, setDate] = useState(initial?.date || '');

  const save = () => {
    onSave({ title: title.trim(), date });
    onClose();
  };

  return (
    <Modal
      title={t('examCountdownTitle')}
      onClose={onClose}
      footer={
        <>
          {(initial?.title || initial?.date) && (
            <Btn
              kind="outline"
              onClick={() => {
                onSave({ title: '', date: '' });
                onClose();
              }}
            >
              {t('clearSelection')}
            </Btn>
          )}
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn onClick={save}>{t('save')}</Btn>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('examTitleLabel')}</label>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('examTitlePlaceholder')}
            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`}
          />
        </div>
        <div>
          <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('examDateLabel')}</label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={`w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none ${c.input}`}
          />
        </div>
      </div>
    </Modal>
  );
}

function DailyGoalModal({ initial, onSave, onClose }) {
  const { c, t } = useApp();
  const [val, setVal] = useState(initial || 50);
  const presets = [20, 30, 50, 80, 100];

  const save = () => {
    const n = Math.max(1, Math.min(1000, Math.round(Number(val) || 50)));
    onSave(n);
    onClose();
  };

  return (
    <Modal
      title={t('dailyGoalTitle')}
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn onClick={save}>{t('save')}</Btn>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className={`mb-1.5 block text-xs font-medium ${c.sub}`}>{t('dailyGoalInputLabel')}</label>
          <input
            autoFocus
            type="number"
            min="1"
            max="1000"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            className={`w-36 rounded-xl border px-3.5 py-2.5 text-sm font-semibold tabular-nums outline-none ${c.input}`}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                playClick();
                setVal(p);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                Number(val) === p ? c.primaryBtn : c.outlineBtn
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
