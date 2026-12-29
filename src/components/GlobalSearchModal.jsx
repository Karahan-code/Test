import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../i18n';
import { Btn } from './ui';
import { ImageLightbox } from './ImageLightbox';
import { RichQuestionText } from './RichQuestionText';
import {
  IconArrowLeft,
  IconBulb,
  IconCheck,
  IconEye,
  IconFile,
  IconFolder,
  IconNote,
  IconPlay,
  IconSearch,
  IconSparkles,
  IconX,
} from './Icons';
import { FolderIcon } from './FolderIcons';
import { playClick } from '../sound';
import { formatStemForDisplay, getFolderIconColor } from '../utils';
import { runGlobalSearch } from '../search';

function HighlightText({ snippet }) {
  const { c } = useApp();
  if (!snippet) return null;
  return (
    <span>
      {snippet.before}
      {snippet.match && <span className={`font-bold ${c.primaryText}`}>{snippet.match}</span>}
      {snippet.after}
    </span>
  );
}

/**
 * Global Turkish-Aware Search Modal (Ctrl+K or Sidebar search click):
 * Searches across Folders, Tests, and full Question content (stems, options, hints, explanations, notes)
 * with filter pills (All / Folders / Tests / Questions), inline Question Preview, and Open-in-Test jump!
 */
export function GlobalSearchModal({ initialQuery = '', onOpenFolder, onOpenTest, onOpenQuestionInTest, onClose }) {
  const { db, c, t } = useApp();
  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState('all'); // 'all' | 'folders' | 'tests' | 'questions'
  const [previewItem, setPreviewItem] = useState(null);
  const [lightboxSrc, setLightboxSrc] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (previewItem) setPreviewItem(null);
        else onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, previewItem]);

  const res = useMemo(() => runGlobalSearch(db, query, { maxQuestions: 80 }), [db, query]);
  const totalCount = res.folders.length + res.tests.length + res.questions.length;

  const pills = [
    { id: 'all', label: t('searchFilterAll'), count: totalCount },
    { id: 'folders', label: t('folders'), count: res.folders.length },
    { id: 'tests', label: t('testsLabel'), count: res.tests.length },
    { id: 'questions', label: t('searchFilterQuestions'), count: res.questions.length },
  ];

  const fieldLabel = (field) => {
    if (field === 'stem') return t('question');
    if (field === 'option') return t('searchFieldOption');
    if (field === 'hint') return t('hint');
    if (field === 'note') return t('myNote');
    return t('explanationTitle');
  };

  const showFolders = (tab === 'all' || tab === 'folders') && res.folders.length > 0;
  const showTests = (tab === 'all' || tab === 'tests') && res.tests.length > 0;
  const showQuestions = (tab === 'all' || tab === 'questions') && res.questions.length > 0;

  return createPortal(
    <div
      data-modal="1"
      className={`fixed inset-0 z-[95] flex items-start justify-center p-4 pt-12 ${c.overlay}`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div className={`pop flex max-h-[82vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border shadow-2xl ${c.card} ${c.border} ${c.text}`}>
        {/* Search Input Header */}
        <div className={`flex items-center gap-3 border-b px-5 py-3.5 ${c.border}`}>
          {previewItem ? (
            <button
              type="button"
              onClick={() => setPreviewItem(null)}
              className={`rounded-full p-1.5 ${c.ghostBtn}`}
              title={t('back')}
            >
              <IconArrowLeft size={17} />
            </button>
          ) : (
            <IconSearch size={18} className={c.sub} />
          )}
          <input
            ref={inputRef}
            value={query}
            spellCheck={false}
            onChange={(e) => {
              setQuery(e.target.value);
              if (previewItem) setPreviewItem(null);
            }}
            placeholder={t('globalSearchPlaceholder')}
            className={`min-w-0 flex-1 bg-transparent text-base outline-none ${c.text} placeholder-[#9AA0A6]`}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className={`rounded-full p-1 ${c.ghostBtn}`}>
              <IconX size={15} />
            </button>
          )}
          <span className={`hidden rounded-md border px-2 py-0.5 text-[10px] font-semibold sm:inline ${c.border} ${c.sub}`}>
            ESC
          </span>
        </div>

        {/* Filter Pills */}
        {!previewItem && (
          <div className={`flex flex-wrap items-center gap-1.5 border-b px-5 py-2.5 ${c.border}`}>
            {pills.map((p) => {
              const active = tab === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    playClick();
                    setTab(p.id);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active ? c.primaryBtn : c.outlineBtn
                  }`}
                >
                  <span>{p.label}</span>
                  {query.trim() && (
                    <span className={active ? 'opacity-85' : c.sub}>({p.count})</span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div className="selectable flex-1 overflow-y-auto p-5">
          {previewItem ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full border px-2.5 py-0.5 font-semibold ${c.border} ${c.bg} ${c.text}`}>
                    {previewItem.test.name} · #{previewItem.questionIndex + 1}
                  </span>
                  {previewItem.folderPath && (
                    <span className={`inline-flex items-center gap-1 ${c.sub}`}>
                      <span style={{ color: previewItem.folderColor }}>
                        <IconFolder size={12} />
                      </span>
                      {previewItem.folderPath}
                    </span>
                  )}
                </div>
                <Btn
                  className="!px-4 !py-1.5 text-xs"
                  onClick={() => {
                    onOpenQuestionInTest?.(previewItem.test, previewItem.questionIndex);
                    onClose?.();
                  }}
                >
                  <IconPlay size={12} /> {t('openInTest')}
                </Btn>
              </div>

              <p className={`whitespace-pre-line text-base font-bold leading-relaxed ${c.text}`}>
                <RichQuestionText text={formatStemForDisplay(previewItem.question.text)} />
              </p>

              {previewItem.question.questionImage && (
                <img
                  src={previewItem.question.questionImage}
                  alt=""
                  onClick={() => setLightboxSrc(previewItem.question.questionImage)}
                  className={`max-h-56 cursor-zoom-in rounded-xl border object-contain ${c.border}`}
                />
              )}

              <div className="space-y-2">
                {(previewItem.question.options || []).map((o, oi) => {
                  const isRight = o.key === previewItem.question.correct;
                  return (
                    <div
                      key={o.key}
                      className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                        isRight ? c.correctBox : `${c.bg} ${c.border}`
                      }`}
                    >
                      <div className={c.text}>
                        <b className="mr-2">{o.key})</b>
                        <RichQuestionText text={o.text} />
                        {isRight && <span className={`ml-2 text-xs font-bold ${c.correctText}`}>✓ {t('correctAnswer')}</span>}
                      </div>
                      {previewItem.question.optionImages?.[oi] && (
                        <img
                          src={previewItem.question.optionImages[oi]}
                          alt={o.key}
                          className="mt-1.5 max-h-20 rounded-lg object-contain"
                        />
                      )}
                      {o.explanation && <p className={`mt-1 text-xs ${c.sub}`}>{o.explanation}</p>}
                    </div>
                  );
                })}
              </div>

              {previewItem.question.hint && (
                <div className={`rounded-xl border px-4 py-3 text-xs ${c.hintBox}`}>
                  <div className={`mb-1 flex items-center gap-1.5 font-bold ${c.hintText}`}>
                    <IconBulb size={13} /> {t('hintTitle')}
                  </div>
                  <p className={c.text}>{previewItem.question.hint}</p>
                </div>
              )}

              {previewItem.question.explanation && (
                <div className={`rounded-xl border px-4 py-3 text-xs ${c.bg} ${c.border}`}>
                  <div className={`mb-1 flex items-center gap-1.5 font-bold ${c.primaryText}`}>
                    <IconSparkles size={13} /> {t('explanationTitle')}
                  </div>
                  <p className={c.text}>{previewItem.question.explanation}</p>
                </div>
              )}

              {previewItem.question.userNote && (
                <div className={`rounded-xl border px-4 py-3 text-xs ${c.warnBox}`}>
                  <div className="mb-1 flex items-center gap-1.5 font-bold">
                    <IconNote size={13} /> {t('myNote')}
                  </div>
                  <p className={`whitespace-pre-line ${c.text}`}>{previewItem.question.userNote}</p>
                </div>
              )}
            </div>
          ) : !query.trim() ? (
            <div className="py-14 text-center">
              <IconSearch size={28} className={`mx-auto mb-3 opacity-50 ${c.sub}`} />
              <p className={`text-sm font-medium ${c.text}`}>{t('globalSearchPromptTitle')}</p>
              <p className={`mt-1 text-xs ${c.sub}`}>{t('globalSearchPromptDesc')}</p>
            </div>
          ) : !showFolders && !showTests && !showQuestions ? (
            <div className="py-14 text-center text-sm">
              <p className={c.sub}>{t('noResults')}</p>
            </div>
          ) : (
            <div className="space-y-5">
              {showFolders && (
                <section>
                  <div className={`mb-2 text-[11px] font-semibold uppercase tracking-wider ${c.sub}`}>
                    {t('folders')} ({res.folders.length})
                  </div>
                  <div className="space-y-1.5">
                    {res.folders.map((item) => (
                      <button
                        key={item.folder.id}
                        type="button"
                        onClick={() => {
                          playClick();
                          onOpenFolder?.(item.folder.id);
                          onClose?.();
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${c.border} ${c.bg} ${c.cardHover}`}
                      >
                        <span style={{ color: getFolderIconColor(item.folder) }} className="flex flex-none">
                          <FolderIcon icon={item.folder.icon} size={17} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate text-sm font-semibold ${c.text}`}>{item.folder.name}</span>
                          {item.path !== item.folder.name && (
                            <span className={`block truncate text-[11px] ${c.sub}`}>{item.path}</span>
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {showTests && (
                <section>
                  <div className={`mb-2 text-[11px] font-semibold uppercase tracking-wider ${c.sub}`}>
                    {t('testsLabel')} ({res.tests.length})
                  </div>
                  <div className="space-y-1.5">
                    {res.tests.map((item) => (
                      <button
                        key={item.test.id}
                        type="button"
                        onClick={() => {
                          playClick();
                          onOpenTest?.(item.test);
                          onClose?.();
                        }}
                        className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${c.border} ${c.bg} ${c.cardHover}`}
                      >
                        <IconFile size={16} className={`flex-none ${c.primaryText}`} />
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate text-sm font-semibold ${c.text}`}>{item.test.name}</span>
                          <span className={`block truncate text-[11px] ${c.sub}`}>
                            {t('questionsCount', { n: item.test.questions.length })}
                            {item.folderPath ? ` · ${item.folderPath}` : ''}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {showQuestions && (
                <section>
                  <div className={`mb-2 text-[11px] font-semibold uppercase tracking-wider ${c.sub}`}>
                    {t('searchFilterQuestions')} ({res.questions.length})
                  </div>
                  <div className="space-y-2">
                    {res.questions.map((item) => (
                      <div
                        key={`${item.test.id}-${item.question.id}`}
                        className={`rounded-xl border p-3.5 transition-colors ${c.border} ${c.bg}`}
                      >
                        <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                          <span className={`rounded-full border px-2 py-0.5 font-semibold ${c.border} ${c.card} ${c.text}`}>
                            {item.test.name} · #{item.questionIndex + 1}
                          </span>
                          {item.folderPath && (
                            <span className={`inline-flex items-center gap-1 ${c.sub}`}>
                              <span style={{ color: item.folderColor }}>
                                <IconFolder size={11} />
                              </span>
                              {item.folderPath}
                            </span>
                          )}
                          <span className={`rounded-full border px-2 py-0.5 font-medium ${c.badgePdf}`}>
                            {fieldLabel(item.matchedField)}
                          </span>
                        </div>

                        <p className={`text-sm leading-relaxed ${c.text}`}>
                          <HighlightText snippet={item.snippet} />
                        </p>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <Btn
                            kind="outline"
                            className="!px-3 !py-1 text-xs"
                            onClick={() => setPreviewItem(item)}
                          >
                            <IconEye size={13} /> {t('previewQuestion')}
                          </Btn>
                          <Btn
                            className="!px-3 !py-1 text-xs"
                            onClick={() => {
                              onOpenQuestionInTest?.(item.test, item.questionIndex);
                              onClose?.();
                            }}
                          >
                            <IconPlay size={11} /> {t('openInTest')}
                          </Btn>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc('')} />
    </div>,
    document.body
  );
}
