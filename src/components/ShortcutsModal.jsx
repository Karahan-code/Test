import { useApp } from '../i18n';
import { Modal } from './ui';
import { IconKeyboard } from './Icons';

function Kbd({ children }) {
  const { themeName } = useApp();
  const isDark = themeName === 'dark';
  return (
    <kbd
      className={`inline-flex min-w-[24px] items-center justify-center rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-bold ${
        isDark
          ? 'border-[#3C4043] bg-[#26282C] text-[#E8EAED]'
          : 'border-[#DADCE0] bg-[#F1F3F4] text-[#202124]'
      }`}
    >
      {children}
    </kbd>
  );
}

/**
 * Categorized Keyboard Shortcuts Guide Modal (triggered by `?` anywhere outside inputs,
 * the Sidebar footer `?` button, or the Quiz `⋮` menu).
 */
export function ShortcutsModal({ onClose }) {
  const { c, t } = useApp();

  const sections = [
    {
      title: t('shortcutsSectionQuiz'),
      items: [
        { keys: ['A', '–', 'E'], desc: t('shortcutSelectOpt') },
        { keys: [t('shortcutRightClickKey')], desc: t('shortcutEliminateOpt') },
        { keys: ['←', '→'], desc: t('shortcutNavQuestions') },
        { keys: ['Enter'], desc: t('shortcutNextOrFinish') },
        { keys: ['H'], desc: t('shortcutToggleHint') },
        { keys: ['N'], desc: t('shortcutToggleNote') },
        { keys: ['S'], desc: t('shortcutToggleStar') },
        { keys: ['M'], desc: t('shortcutToggleUnsure') },
        { keys: ['G'], desc: t('shortcutToggleMap') },
        { keys: ['R'], desc: t('shortcutToggleTts') },
        { keys: ['F', 'F11'], desc: t('shortcutToggleFocus') },
      ],
    },
    {
      title: t('shortcutsSectionFlashcards'),
      items: [
        { keys: ['Space'], desc: t('shortcutFlipCard') },
        { keys: ['1'], desc: t('shortcutFlashAgain') },
        { keys: ['2'], desc: t('shortcutFlashGotIt') },
      ],
    },
    {
      title: t('shortcutsSectionGeneral'),
      items: [
        { keys: ['Ctrl', 'K'], desc: t('shortcutGlobalSearch') },
        { keys: ['Alt', '← / →'], desc: t('shortcutHistoryNav') },
        { keys: ['Ctrl', 'B'], desc: t('shortcutEditorBold') },
        { keys: ['Ctrl', 'U'], desc: t('shortcutEditorUnderline') },
        { keys: ['?'], desc: t('shortcutOpenGuide') },
        { keys: ['Esc'], desc: t('shortcutCloseEsc') },
      ],
    },
  ];

  return (
    <Modal
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-2">
          <IconKeyboard size={18} className={c.primaryText} />
          {t('shortcutsTitle')}
        </span>
      }
      width="max-w-2xl"
    >
      <div className="grid gap-5 md:grid-cols-2">
        {sections.map((sec, si) => (
          <div
            key={sec.title}
            className={`rounded-2xl border p-4 ${c.border} ${c.bg} ${si === 0 ? 'md:row-span-2' : ''}`}
          >
            <h3 className={`mb-3 text-xs font-bold uppercase tracking-wider ${c.primaryText}`}>
              {sec.title}
            </h3>
            <div className="space-y-2">
              {sec.items.map((it) => (
                <div key={it.desc} className="flex items-center justify-between gap-3 text-xs">
                  <span className={c.text}>{it.desc}</span>
                  <div className="flex flex-none items-center gap-1">
                    {it.keys.map((k, ki) => (
                      <Kbd key={ki}>{k}</Kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
