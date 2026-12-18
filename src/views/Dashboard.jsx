import { useRef, useState } from 'react';
import { useApp } from '../i18n';
import { Menu, Btn, TopControls } from '../components/ui';
import { testMenuItems } from '../components/testMenu';
import { IconDots, IconFile, IconFolder, IconPlay, IconUpload, IconPlus } from '../components/Icons';
import { fmt2, formatDate, sampleQuestions } from '../utils';

export function latestAttempt(test) {
  const full = test.attempts.filter((a) => a.kind !== 'retry');
  const list = full.length ? full : test.attempts;
  return list.length ? list[list.length - 1] : null;
}

export function Dashboard({ scope, search, onPickFile, onTestAction }) {
  const { db, c, t, lang, actions } = useApp();
  const fileRef = useRef(null);
  const [hover, setHover] = useState(false);

  const q = search.trim().toLowerCase();
  let tests = db.tests;
  let title = t('allTests');
  if (scope.type === 'folder') {
    tests = tests.filter((x) => x.folderId === scope.id);
    title = db.folders.find((f) => f.id === scope.id)?.name || title;
  } else if (scope.type === 'unfiled') {
    tests = tests.filter((x) => !x.folderId);
    title = t('unfiled');
  }
  if (q) tests = tests.filter((x) => x.name.toLowerCase().includes(q));

  const pick = (file) => {
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return;
    onPickFile(file);
  };

  const createSample = () =>
    actions.addTest({
      name: t('sampleName'),
      folderId: scope.type === 'folder' ? scope.id : null,
      questions: sampleQuestions(lang),
    });

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between px-8 pb-4 pt-5">
        <div className="min-w-0">
          <h1 className={`truncate text-2xl font-bold tracking-tight ${c.text}`}>{title}</h1>
          <p className={`mt-0.5 text-sm ${c.sub}`}>{tests.length === 1 ? t('testsCount1') : t('testsCount', { n: tests.length })}</p>
        </div>
        <TopControls />
      </header>

      <div className="flex-1 overflow-y-auto px-8 pb-10">
        <div
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              setHover(true);
            }
          }}
          onDragLeave={() => setHover(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setHover(false);
            pick(e.dataTransfer.files?.[0]);
          }}
          className={`mb-6 flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed px-6 py-5 transition-colors ${
            hover ? c.dropActive : `${c.border} ${c.cardHover}`
          }`}
        >
          <div className={`flex h-12 w-12 flex-none items-center justify-center rounded-xl ${c.cardAlt} ${c.primaryText}`}>
            <IconUpload size={22} />
          </div>
          <div>
            <div className={`font-semibold ${c.text}`}>{hover ? t('dropActive') : t('dropPdf')}</div>
            <div className={`text-sm ${c.sub}`}>{t('dropPdfSub')}</div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>

        {tests.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className={`mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${c.cardAlt} ${c.sub}`}>
              <IconFile size={30} />
            </div>
            <h3 className={`text-lg font-semibold ${c.text}`}>{q ? t('noResults') : t('emptyTitle')}</h3>
            {!q && (
              <>
                <p className={`mt-1 max-w-sm text-sm ${c.sub}`}>{t('emptyMsg')}</p>
                <Btn kind="outline" className="mt-5" onClick={createSample}>
                  <IconPlus size={16} /> {t('createSample')}
                </Btn>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {tests.map((test) => (
              <TestCard key={test.id} test={test} onTestAction={onTestAction} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TestCard({ test, onTestAction }) {
  const { db, c, t, lang } = useApp();
  const att = latestAttempt(test);
  const folder = db.folders.find((f) => f.id === test.folderId);
  const scoreColor = !att ? c.sub : att.score >= 70 ? c.correctText : att.score >= 40 ? c.primaryText : c.wrongText;

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/test-id', test.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={`group flex flex-col rounded-2xl border p-5 transition-colors ${c.card} ${c.border} ${c.borderHover}`}
    >
      <div className="flex items-start gap-3">
        <div className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl ${c.cardAlt} ${c.primaryText}`}>
          <IconFile size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className={`truncate text-base font-semibold ${c.text}`} title={test.name}>
            {test.name}
          </h3>
          <div className={`mt-0.5 flex items-center gap-2 text-xs ${c.sub}`}>
            <span>{test.questions.length === 1 ? t('questionsCount1') : t('questionsCount', { n: test.questions.length })}</span>
            {folder && (
              <span className="flex items-center gap-1">
                · <IconFolder size={12} /> {folder.name}
              </span>
            )}
          </div>
        </div>
        <Menu
          trigger={
            <span className={`block rounded-full p-1.5 ${c.ghostBtn}`}>
              <IconDots size={18} />
            </span>
          }
          items={testMenuItems(test, t, onTestAction)}
        />
      </div>

      <div className={`my-4 flex items-end justify-between border-t pt-4 ${c.border}`}>
        <div>
          <div className={`text-[11px] font-medium uppercase tracking-wider ${c.sub}`}>{t('latestScore')}</div>
          {att ? (
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className={`text-2xl font-bold ${scoreColor}`}>{fmt2(att.score)}</span>
              <span className={`text-xs ${c.sub}`}>/ 100 · {formatDate(att.date, lang)}</span>
            </div>
          ) : (
            <div className={`mt-1 text-sm ${c.sub}`}>{t('noAttempts')}</div>
          )}
        </div>
        <Btn onClick={() => onTestAction('start', test)}>
          <IconPlay size={13} /> {t('start')}
        </Btn>
      </div>
    </div>
  );
}
