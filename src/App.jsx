import { useEffect, useState } from 'react';
import { useApp } from './i18n';
import { Sidebar } from './components/Sidebar';
import { Btn, ConfirmModal, Modal, PromptModal } from './components/ui';
import { AppLogo, IconFolder, IconSidebar, IconCheck, IconBulb, IconClock } from './components/Icons';
import { Dashboard } from './views/Dashboard';
import { ImportView } from './views/ImportView';
import { TestEditorView } from './views/TestEditorView';
import { QuizView } from './views/QuizView';
import { ResultsView } from './views/ResultsView';
import { SettingsView } from './views/SettingsView';
import { fmt2, formatDateTime, formatDuration, isQuestionValid } from './utils';

export default function App() {
  const { db, c, t, lang, actions, settings, toast } = useApp();
  const [view, setView] = useState('dashboard'); // dashboard | import | editor | quiz | results | settings
  const [scope, setScope] = useState({ type: 'all' });
  const [search, setSearch] = useState('');
  const [pendingFile, setPendingFile] = useState(null);
  const [importKey, setImportKey] = useState(0);
  const [editTestId, setEditTestId] = useState(null);
  const [session, setSession] = useState(null);
  const [result, setResult] = useState(null);
  const [modal, setModal] = useState(null);

  const goDashboard = (sc) => {
    if (sc) setScope(sc);
    setView('dashboard');
  };

  const openImport = (file = null) => {
    setPendingFile(file);
    setImportKey((k) => k + 1);
    setView('import');
  };

  // Window-level PDF drop (works from any non-quiz screen)
  useEffect(() => {
    const over = (e) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
    };
    const drop = (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      const f = e.dataTransfer.files?.[0];
      if (!f) return;
      if (view === 'quiz' || view === 'import' || view === 'editor') return;
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
        toast(t('onlyPdf'));
        return;
      }
      openImport(f);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [view, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const startSession = (opts) => {
    setSession({ ...opts, sid: Date.now() });
    setResult(null);
    setView('quiz');
  };

  const onTestAction = (type, test) => {
    if (type === 'edit') {
      setEditTestId(test.id);
      setView('editor');
    } else setModal({ type, test });
  };

  const sessionTest = (id) => db.tests.find((x) => x.id === id);

  const editTest = editTestId ? sessionTest(editTestId) : null;
  const inQuiz = view === 'quiz';

  return (
    <div className={`flex h-screen flex-col ${c.bg} ${c.text}`}>
      {/* custom title bar (native window controls are overlaid on the right) */}
      <div className="drag flex h-10 flex-none items-center gap-2 pl-3 pr-40">
        {!inQuiz && (
          <button
            onClick={() => actions.setSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
            title={settings.sidebarCollapsed ? t('expand') : t('collapse')}
            className={`no-drag rounded-lg p-1.5 ${c.ghostBtn}`}
          >
            <IconSidebar size={17} />
          </button>
        )}
        <AppLogo size={18} />
        <span className={`text-sm font-semibold ${c.text}`}>{t('appName')}</span>
      </div>

      <div className="flex min-h-0 flex-1">
        {!inQuiz && (
          <Sidebar
            view={view}
            scope={scope}
            setScope={(sc) => goDashboard(sc)}
            search={search}
            setSearch={setSearch}
            onImport={() => openImport()}
            onSettings={() => setView('settings')}
            onTestAction={onTestAction}
          />
        )}
        <main className="min-w-0 flex-1 overflow-hidden">
          {view === 'dashboard' && (
            <Dashboard scope={scope} search={search} onPickFile={openImport} onTestAction={onTestAction} />
          )}
          {view === 'import' && (
            <ImportView
              key={importKey}
              initialFile={pendingFile}
              defaultFolderId={scope.type === 'folder' ? scope.id : ''}
              goSettings={() => setView('settings')}
              onCancel={() => goDashboard()}
              onDone={(id, folderId) => {
                toast(t('saved'));
                goDashboard(folderId ? { type: 'folder', id: folderId } : { type: 'all' });
              }}
            />
          )}
          {view === 'editor' && editTest && <TestEditorView key={editTest.id} test={editTest} onClose={() => goDashboard()} />}
          {view === 'settings' && <SettingsView />}
          {view === 'quiz' && session && (
            <QuizView
              key={session.sid}
              session={session}
              onExit={() => goDashboard()}
              onFinish={(attempt, questions) => {
                actions.addAttempt(session.testId, attempt);
                setResult({ attempt, questions, session });
                setView('results');
              }}
            />
          )}
          {view === 'results' && result && (
            <ResultsView
              result={{ ...result, testName: result.session.testName }}
              onDashboard={() => goDashboard()}
              onRetake={() => {
                const tst = sessionTest(result.session.testId);
                if (!tst) return goDashboard();
                startSession({ ...result.session, questions: tst.questions, kind: 'full' });
              }}
              onRetry={(subset) =>
                startSession({
                  ...result.session,
                  questions: subset,
                  mode: 'study',
                  limitSec: 0,
                  kind: 'retry',
                })
              }
            />
          )}
        </main>
      </div>

      {/* test action modals */}
      {modal?.type === 'start' && (
        <ModeModal
          test={modal.test}
          onClose={() => setModal(null)}
          onBegin={(mode, limitSec) => {
            const valid = modal.test.questions.filter(isQuestionValid);
            const questions = valid.length ? valid : modal.test.questions;
            setModal(null);
            startSession({
              testId: modal.test.id,
              testName: modal.test.name,
              questions,
              mode,
              limitSec,
              kind: 'full',
            });
          }}
        />
      )}
      {modal?.type === 'rename' && (
        <PromptModal
          title={t('renameTest')}
          label={t('testName')}
          initial={modal.test.name}
          onClose={() => setModal(null)}
          onSubmit={(name) => actions.updateTest(modal.test.id, { name })}
        />
      )}
      {modal?.type === 'move' && <MoveModal test={modal.test} onClose={() => setModal(null)} />}
      {modal?.type === 'history' && <HistoryModal test={modal.test} onClose={() => setModal(null)} />}
      {modal?.type === 'delete' && (
        <ConfirmModal
          title={t('deleteTest')}
          message={t('deleteTestMsg', { name: modal.test.name })}
          confirmLabel={t('delete')}
          onClose={() => setModal(null)}
          onConfirm={() => actions.deleteTest(modal.test.id)}
        />
      )}
    </div>
  );
}

function ModeModal({ test, onClose, onBegin }) {
  const { c, t } = useApp();
  const [mode, setMode] = useState('study');
  const [minutes, setMinutes] = useState(Math.max(1, Math.round(test.questions.length * 1.0)));

  const opts = [
    { id: 'study', title: t('studyMode'), desc: t('studyDesc'), icon: <IconBulb size={20} /> },
    { id: 'exam', title: t('examMode'), desc: t('examDesc'), icon: <IconClock size={20} /> },
  ];

  return (
    <Modal
      title={`${t('startTest')} · ${test.name}`}
      width="max-w-lg"
      onClose={onClose}
      footer={
        <>
          <Btn kind="outline" onClick={onClose}>
            {t('cancel')}
          </Btn>
          <Btn onClick={() => onBegin(mode, mode === 'exam' ? Math.max(0, Number(minutes) || 0) * 60 : 0)}>{t('beginTest')}</Btn>
        </>
      }
    >
      <p className={`mb-3 text-sm ${c.sub}`}>{t('chooseMode')}</p>
      <div className="space-y-3">
        {opts.map((o) => (
          <button
            key={o.id}
            onClick={() => setMode(o.id)}
            className={`flex w-full items-start gap-3 rounded-2xl border-2 p-4 text-left ${
              mode === o.id ? c.selectedBox : `${c.border} ${c.bg}`
            }`}
          >
            <span className={`mt-0.5 ${mode === o.id ? c.primaryText : c.sub}`}>{o.icon}</span>
            <span>
              <span className={`block font-semibold ${c.text}`}>{o.title}</span>
              <span className={`block text-sm ${c.sub}`}>{o.desc}</span>
            </span>
          </button>
        ))}
      </div>
      {mode === 'exam' && (
        <div className="mt-4">
          <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('timeLimit')}</label>
          <input
            type="number"
            min="0"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            className={`w-32 rounded-xl border px-3.5 py-2 text-sm outline-none ${c.input}`}
          />
        </div>
      )}
      <p className={`mt-4 text-xs ${c.sub}`}>{t('shortcuts')}</p>
    </Modal>
  );
}

function MoveModal({ test, onClose }) {
  const { db, c, t, actions } = useApp();
  const options = [{ id: null, name: t('unfiled') }, ...db.folders];
  return (
    <Modal title={t('moveToFolder')} onClose={onClose}>
      <div className="space-y-1.5">
        {options.map((f) => {
          const current = (test.folderId || null) === f.id;
          return (
            <button
              key={f.id ?? 'none'}
              onClick={() => {
                actions.moveTest(test.id, f.id);
                onClose();
              }}
              className={`flex w-full items-center gap-3 rounded-xl border px-4 py-2.5 text-left text-sm ${
                current ? c.selectedBox : `${c.border} ${c.cardHover}`
              } ${c.text}`}
            >
              <IconFolder size={16} className={c.sub} />
              <span className="flex-1 truncate">{f.name}</span>
              {current && <IconCheck size={15} className={c.primaryText} />}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

function HistoryModal({ test, onClose }) {
  const { c, t, lang } = useApp();
  const list = [...test.attempts].reverse();
  return (
    <Modal title={`${t('history')} · ${test.name}`} width="max-w-lg" onClose={onClose}>
      {list.length === 0 ? (
        <p className={`text-sm ${c.sub}`}>{t('historyEmpty')}</p>
      ) : (
        <div className="space-y-2">
          {list.map((a) => (
            <div key={a.id} className={`flex items-center justify-between rounded-xl border px-4 py-3 ${c.border} ${c.bg}`}>
              <div>
                <div className={`text-sm font-medium ${c.text}`}>{formatDateTime(a.date, lang)}</div>
                <div className={`text-xs ${c.sub}`}>
                  {a.mode === 'exam' ? t('examMode') : t('studyMode')}
                  {a.kind === 'retry' ? ` · ${t('reviewSession')}` : ''} · ✓{a.correct} ✕{a.wrong} –{a.blank} ·{' '}
                  {formatDuration(a.durationSec)}
                </div>
              </div>
              <div className={`text-xl font-bold tabular-nums ${c.primaryText}`}>{fmt2(a.score)}</div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
