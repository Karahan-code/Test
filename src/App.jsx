import { useEffect, useState } from 'react';
import { useApp } from './i18n';
import { countMissingEnrich, useImportQueue } from './importQueue';
import { Sidebar } from './components/Sidebar';
import { Btn, ConfirmModal, Modal, PromptModal } from './components/ui';
import {
  EnrichTestModal,
  FolderColorModal,
  FolderCreateModal,
  FolderDeleteModal,
  HierarchicalMoveModal,
} from './components/FolderModals';
import { AppLogo, IconSidebar, IconBulb, IconClock } from './components/Icons';
import { Dashboard } from './views/Dashboard';
import { ImportView } from './views/ImportView';
import { TestEditorView } from './views/TestEditorView';
import { QuizView } from './views/QuizView';
import { ResultsView } from './views/ResultsView';
import { SettingsView } from './views/SettingsView';
import { fmt2, formatDateTime, formatDuration, getDescendantFolderIds, isQuestionValid } from './utils';

export default function App() {
  const { db, c, t, lang, actions, settings, aiEnabled, toast } = useApp();
  const { enqueueFile, enqueueTestEnrich } = useImportQueue();
  const [view, setView] = useState('dashboard'); // dashboard | import | editor | quiz | results | settings
  const [scope, setScope] = useState({ type: 'all' });
  const [search, setSearch] = useState('');
  const [reviewJob, setReviewJob] = useState(null);
  const [importKey, setImportKey] = useState(0);
  const [editTestId, setEditTestId] = useState(null);
  const [session, setSession] = useState(null);
  const [result, setResult] = useState(null);
  const [modal, setModal] = useState(null);

  const goDashboard = (sc) => {
    if (sc) setScope(sc);
    setView('dashboard');
  };

  const openImport = (job = null) => {
    setReviewJob(job);
    setImportKey((k) => k + 1);
    setView('import');
  };

  // Window-level PDF drop: enqueues in background without blocking or forcing navigation
  useEffect(() => {
    const over = (e) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
    };
    const drop = (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      const files = Array.from(e.dataTransfer.files || []);
      if (!files.length) return;
      if (view === 'import') return;
      const folderId = scope.type === 'folder' ? scope.id : null;
      for (const f of files) enqueueFile(f, { folderId });
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [view, scope, enqueueFile]);

  const startSession = (opts) => {
    setSession({ ...opts, sid: Date.now() });
    setResult(null);
    setView('quiz');
  };

  const requestEnrich = (test) => {
    if (!aiEnabled) {
      toast(t('aiNotConfigured'), {
        actionLabel: t('openSettings'),
        onAction: () => setView('settings'),
      });
      return;
    }
    const missing = countMissingEnrich(test.questions);
    const total = test.questions.length;
    // Run immediately if no questions have hints/explanations yet; otherwise offer Fill missing vs Regenerate all
    if (missing === total && total > 0) {
      enqueueTestEnrich(test, { mode: 'missing', onOpenSettings: () => setView('settings') });
    } else {
      setModal({ type: 'enrich', test, missingCount: missing });
    }
  };

  const onTestAction = (type, test) => {
    if (type === 'edit') {
      setEditTestId(test.id);
      setView('editor');
    } else if (type === 'enrich') {
      requestEnrich(test);
    } else {
      setModal({ type, test });
    }
  };

  const onFolderAction = (type, folder) => {
    if (type === 'newFolder') setModal({ type: 'newFolder', parentFolder: null });
    else if (type === 'newSubfolder') setModal({ type: 'newFolder', parentFolder: folder });
    else if (type === 'renameFolder') setModal({ type: 'renameFolder', folder });
    else if (type === 'colorFolder') setModal({ type: 'colorFolder', folder });
    else if (type === 'moveFolder') setModal({ type: 'moveFolder', folder });
    else if (type === 'deleteFolder') setModal({ type: 'deleteFolder', folder });
  };

  const sessionTest = (id) => db.tests.find((x) => x.id === id);
  const editTest = editTestId ? sessionTest(editTestId) : null;
  const inQuiz = view === 'quiz';

  return (
    <div className={`flex h-screen flex-col ${c.bg} ${c.text}`}>
      {/* custom title bar */}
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
            onImport={() => openImport(null)}
            onSettings={() => setView('settings')}
            onOpenJobs={() => goDashboard({ type: 'all' })}
            onTestAction={onTestAction}
            onFolderAction={onFolderAction}
          />
        )}
        <main className="min-w-0 flex-1 overflow-hidden">
          {view === 'dashboard' && (
            <Dashboard
              scope={scope}
              setScope={(sc) => goDashboard(sc)}
              search={search}
              onReviewJob={(job) => openImport(job)}
              onTestAction={onTestAction}
              onFolderAction={onFolderAction}
            />
          )}
          {view === 'import' && (
            <ImportView
              key={importKey}
              reviewJob={reviewJob}
              defaultFolderId={scope.type === 'folder' ? scope.id : ''}
              goSettings={() => setView('settings')}
              onCancel={() => goDashboard()}
              onQueued={(folderId) => goDashboard(folderId ? { type: 'folder', id: folderId } : { type: 'all' })}
              onDone={(_id, folderId) => {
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
              onRequestEnrich={requestEnrich}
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

      {/* Test action modals */}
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
      {modal?.type === 'enrich' && (
        <EnrichTestModal
          test={modal.test}
          missingCount={modal.missingCount}
          onClose={() => setModal(null)}
          onConfirm={(mode) =>
            enqueueTestEnrich(modal.test, { mode, onOpenSettings: () => setView('settings') })
          }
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
      {modal?.type === 'move' && (
        <HierarchicalMoveModal
          itemType="test"
          item={modal.test}
          onClose={() => setModal(null)}
          onMove={(targetFolderId) => actions.moveTest(modal.test.id, targetFolderId)}
        />
      )}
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

      {/* Nested folder modals */}
      {modal?.type === 'newFolder' && (
        <FolderCreateModal
          parentFolder={modal.parentFolder}
          onClose={() => setModal(null)}
          onSubmit={({ name, parentId, color }) => {
            const id = actions.addFolder(name, { parentId, color });
            goDashboard({ type: 'folder', id });
          }}
        />
      )}
      {modal?.type === 'renameFolder' && (
        <PromptModal
          title={t('renameFolder')}
          label={t('folderName')}
          initial={modal.folder.name}
          onClose={() => setModal(null)}
          onSubmit={(name) => actions.renameFolder(modal.folder.id, name)}
        />
      )}
      {modal?.type === 'colorFolder' && (
        <FolderColorModal
          folder={modal.folder}
          onClose={() => setModal(null)}
          onSelect={(color) => actions.setFolderColor(modal.folder.id, color)}
        />
      )}
      {modal?.type === 'moveFolder' && (
        <HierarchicalMoveModal
          itemType="folder"
          item={modal.folder}
          onClose={() => setModal(null)}
          onMove={(targetParentId) => actions.moveFolder(modal.folder.id, targetParentId)}
        />
      )}
      {modal?.type === 'deleteFolder' && (
        <FolderDeleteModal
          folder={modal.folder}
          onClose={() => setModal(null)}
          onDelete={(deleteMode) => {
            const parentId = modal.folder.parentId || null;
            const doomed =
              deleteMode === 'delete_all'
                ? getDescendantFolderIds(db.folders, modal.folder.id)
                : new Set([modal.folder.id]);
            actions.deleteFolder(modal.folder.id, deleteMode);
            if (scope.type === 'folder' && doomed.has(scope.id)) {
              setScope(parentId ? { type: 'folder', id: parentId } : { type: 'all' });
            }
          }}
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
          <Btn onClick={() => onBegin(mode, mode === 'exam' ? Math.max(0, Number(minutes) || 0) * 60 : 0)}>
            {t('beginTest')}
          </Btn>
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
              <div className="text-right tabular-nums">
                <span className={`text-xl font-bold ${c.primaryText}`}>{fmt2(a.score)}</span>
                <span className={`ml-1 text-xs ${c.sub}`}>/ {a.maxScore ?? 100}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
