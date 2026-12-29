import { useCallback, useEffect, useState } from 'react';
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
import { ManualTextImportModal } from './components/ManualTextImportModal';
import { MixExamModal } from './components/MixExamModal';
import { TestPackImportModal } from './components/TestPackImportModal';
import { RescanRepairModal } from './components/RescanRepairModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { UpdateBanner } from './components/UpdateBanner';
import { BatchRouteModal } from './components/BatchRouteModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { AppLogo, IconBulb, IconCards, IconCheck, IconClock, IconPlay, IconShuffle, IconSidebar } from './components/Icons';
import { Dashboard } from './views/Dashboard';
import { ImportView } from './views/ImportView';
import { TestEditorView } from './views/TestEditorView';
import { QuizView } from './views/QuizView';
import { FlashcardView } from './views/FlashcardView';
import { ResultsView } from './views/ResultsView';
import { SettingsView } from './views/SettingsView';
import { QuestionBankView } from './views/QuestionBankView';
import { StatisticsView } from './views/StatisticsView';
import { CoursesView } from './views/CoursesView';
import { buildFolderPack, buildFullBackupPack, buildMultiTestPack, buildTestPack, parseTestPack, safeFileSlug } from './testpack';
import {
  canGoBack,
  canGoForward,
  createInitialHistory,
  pushHistory,
  stepHistory,
} from './navHistory';
import { EXAM_PRESETS, getExamPreset } from './presets';
import { playClick, playComplete, playStep } from './sound';
import {
  applyOptionOrder,
  fmt2,
  formatDateTime,
  formatDuration,
  getDescendantFolderIds,
  isQuestionValid,
  shuffleArray,
} from './utils';

const WEBSITE_UPDATE_URL = 'https://karahan-code.github.io/Test/';

function prepareRegularTestQuestions(test, { shuffleQuestions = false, shuffleOptions = false } = {}) {
  const valid = test.questions.filter(isQuestionValid);
  const base = valid.length ? valid : test.questions;
  const ordered = shuffleQuestions ? shuffleArray(base) : [...base];
  const shuffledOrder = ordered.map((q) => q.id);
  const optionShuffleMaps = {};

  const questions = ordered.map((q) => {
    if (!shuffleOptions || q.isCancelled || !q.options?.length || q.options.length < 2) return q;
    const origIdx = q.options.map((_, i) => i);
    const perm = shuffleArray(origIdx);
    optionShuffleMaps[q.id] = perm;
    return applyOptionOrder(q, perm);
  });

  return { questions, shuffledOrder, optionShuffleMaps };
}

function reconstructResumedQuestions(test, saved) {
  const valid = test.questions.filter(isQuestionValid);
  const pool = valid.length ? valid : test.questions;
  const byId = new Map(pool.map((q) => [q.id, q]));

  let ordered;
  if (Array.isArray(saved?.shuffledOrder) && saved.shuffledOrder.length) {
    ordered = saved.shuffledOrder.map((id) => byId.get(id)).filter(Boolean);
    for (const q of pool) {
      if (!saved.shuffledOrder.includes(q.id)) ordered.push(q);
    }
  } else {
    ordered = [...pool];
  }

  const maps = saved?.optionShuffleMaps || {};
  return ordered.map((q) => (Array.isArray(maps[q.id]) ? applyOptionOrder(q, maps[q.id]) : q));
}

export default function App() {
  const { db, c, t, lang, themeName, actions, settings, aiEnabled, api, toast } = useApp();
  const { enqueueFile, enqueueBuffer, enqueueTestEnrich } = useImportQueue();
  const [view, setView] = useState('dashboard'); // dashboard | starred | mistakes | stats | courses | import | editor | quiz | flashcards | results | settings
  const [scope, setScope] = useState({ type: 'all' });
  const [search, setSearch] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchInit, setGlobalSearchInit] = useState('');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [batchPdfModal, setBatchPdfModal] = useState(null); // null | { files, defaultFolderId }
  const [quizFocusMode, setQuizFocusMode] = useState(false);
  const [reviewJob, setReviewJob] = useState(null);
  const [importKey, setImportKey] = useState(0);
  const [editTestId, setEditTestId] = useState(null);
  const [session, setSession] = useState(null);
  const [result, setResult] = useState(null);
  const [modal, setModal] = useState(null);
  const [updateStatus, setUpdateStatus] = useState(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [history, setHistory] = useState(() => createInitialHistory({ view: 'dashboard', scope: { type: 'all' } }));

  const applyRouteEntry = useCallback((entry) => {
    if (!entry) return;
    setQuizFocusMode(false);
    if (entry.view === 'dashboard') {
      setScope(entry.scope || { type: 'all' });
      setView('dashboard');
    } else if (entry.view === 'editor') {
      setEditTestId(entry.editTestId || null);
      setView('editor');
    } else {
      setView(entry.view);
    }
  }, []);

  const navigateTo = useCallback(
    (entry) => {
      applyRouteEntry(entry);
      setHistory((prev) => pushHistory(prev, entry));
    },
    [applyRouteEntry]
  );

  const goBack = useCallback(() => {
    setHistory((prev) => {
      const { state: next, entry } = stepHistory(prev, -1, db);
      if (entry) applyRouteEntry(entry);
      return next;
    });
  }, [db, applyRouteEntry]);

  const goForward = useCallback(() => {
    setHistory((prev) => {
      const { state: next, entry } = stepHistory(prev, 1, db);
      if (entry) applyRouteEntry(entry);
      return next;
    });
  }, [db, applyRouteEntry]);

  const nav = {
    canBack: canGoBack(history, db),
    canForward: canGoForward(history, db),
    goBack,
    goForward,
  };

  const goDashboard = useCallback(
    (sc) => {
      const nextScope = sc || scope;
      navigateTo({ view: 'dashboard', scope: nextScope });
    },
    [navigateTo, scope]
  );

  const openImport = (job = null) => {
    setReviewJob(job);
    setImportKey((k) => k + 1);
    setView('import');
  };

  // Global Ctrl+K (Search), `?` (Shortcuts Guide), Alt+ArrowLeft / Alt+ArrowRight (Back/Forward), and Mouse Side Buttons (3 / 4)
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setGlobalSearchInit(search.trim());
        setGlobalSearchOpen((v) => !v);
        return;
      }
      const tag = e.target?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
      if (!inInput && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '?') {
        if (!document.querySelector('[data-modal]') || shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen((v) => !v);
          return;
        }
      }
      if (view === 'quiz' || view === 'flashcards') return;
      if (document.querySelector('[data-modal]')) return;
      if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goBack();
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goForward();
      }
    };
    const onMouseUp = (e) => {
      if (view === 'quiz' || view === 'flashcards') return;
      if (document.querySelector('[data-modal]')) return;
      if (e.button === 3) {
        e.preventDefault();
        goBack();
      } else if (e.button === 4) {
        e.preventDefault();
        goForward();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [search, view, goBack, goForward, shortcutsOpen]);

  // Electron Windows mouse Back/Forward side-button app-command IPC
  useEffect(() => {
    if (typeof api.onNavCommand !== 'function') return;
    return api.onNavCommand((dir) => {
      if (view === 'quiz' || view === 'flashcards') return;
      if (document.querySelector('[data-modal]')) return;
      if (dir === 'back') goBack();
      else if (dir === 'forward') goForward();
    });
  }, [api, view, goBack, goForward]);

  // Subscribe to GitHub auto-updater events from Electron main process
  useEffect(() => {
    api.getUpdateInfo?.().then((info) => info && setUpdateStatus(info));
    if (typeof api.onUpdateStatus !== 'function') return;
    return api.onUpdateStatus((st) => {
      setUpdateStatus(st);
      if (st?.state === 'available' || st?.state === 'downloaded') setUpdateDismissed(false);
      if (st?.checkedAt) actions.setSettings({ lastUpdateCheck: st.checkedAt });
    });
  }, [api, actions]);

  const handleCheckUpdates = useCallback(async () => {
    setUpdateDismissed(false);
    await api.checkForUpdates?.();
  }, [api]);

  const handleOpenUpdateWebsite = useCallback(() => {
    api.openExternal?.(updateStatus?.websiteUrl || WEBSITE_UPDATE_URL);
  }, [api, updateStatus?.websiteUrl]);

  // .testpack Export & Import handlers (guaranteed zero API keys and zero local paths)
  const exportPackPayload = useCallback(
    async (pack, defaultName) => {
      const content = JSON.stringify(pack, null, 2);
      const res = await api.saveTestPackFile?.({ defaultName, content });
      if (res?.ok) {
        playComplete();
        toast(t('packExportedToast'));
      } else if (res && !res.cancelled && res.error) {
        toast(String(res.error).slice(0, 140));
      }
    },
    [api, t, toast]
  );

  const handleExportFullBackup = useCallback(async () => {
    const ver = (await api.getAppVersion?.()) || '1.8.0';
    const stamp = new Date().toISOString().slice(0, 10);
    await exportPackPayload(buildFullBackupPack(db, ver), `Test-Backup-${stamp}.testpack`);
  }, [api, db, exportPackPayload]);

  const handleExportTestPack = useCallback(
    async (test) => {
      const ver = (await api.getAppVersion?.()) || '1.8.0';
      await exportPackPayload(buildTestPack(test, db, ver), `${safeFileSlug(test.name)}.testpack`);
    },
    [api, db, exportPackPayload]
  );

  const handleExportMultiTestPack = useCallback(
    async (tests) => {
      const ver = (await api.getAppVersion?.()) || '1.8.0';
      const stamp = new Date().toISOString().slice(0, 10);
      await exportPackPayload(buildMultiTestPack(tests, db, ver), `Test-Selected-${tests.length}-${stamp}.testpack`);
    },
    [api, db, exportPackPayload]
  );

  const handleExportFolderPack = useCallback(
    async (folder) => {
      const ver = (await api.getAppVersion?.()) || '1.8.0';
      await exportPackPayload(buildFolderPack(folder.id, db, ver), `${safeFileSlug(folder.name)}.testpack`);
    },
    [api, db, exportPackPayload]
  );

  const openParsedPackText = useCallback(
    (rawText, fileName, defaultFolderId = null) => {
      const parsed = parseTestPack(rawText);
      if (!parsed.ok) {
        toast(t('packInvalidToast'));
        return;
      }
      setModal({ type: 'importPack', fileName, parsed, defaultFolderId });
    },
    [t, toast]
  );

  const handleDropTestPackFile = useCallback(
    async (file, defaultFolderId = null) => {
      try {
        const text = await file.text();
        openParsedPackText(text, file.name, defaultFolderId);
      } catch {
        toast(t('packInvalidToast'));
      }
    },
    [openParsedPackText, toast, t]
  );

  const handleImportPackDialog = useCallback(
    async (defaultFolderId = null) => {
      if (api.isElectron && typeof api.openTestPackFile === 'function') {
        const res = await api.openTestPackFile();
        if (res?.ok && res.content) {
          openParsedPackText(res.content, res.fileName, defaultFolderId);
        }
        return;
      }
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.testpack,.json,application/json';
      input.onchange = () => {
        const f = input.files?.[0];
        if (f) handleDropTestPackFile(f, defaultFolderId);
      };
      input.click();
    },
    [api, openParsedPackText, handleDropTestPackFile]
  );

  // OS .testpack file association (cold-start + warm second-instance)
  useEffect(() => {
    api.consumePendingTestPack?.().then((payload) => {
      if (payload?.content) openParsedPackText(payload.content, payload.fileName || 'package.testpack', null);
    });
    if (typeof api.onOpenedTestPack !== 'function') return;
    return api.onOpenedTestPack((payload) => {
      if (payload?.content) openParsedPackText(payload.content, payload.fileName || 'package.testpack', null);
    });
  }, [api, openParsedPackText]);

  // In-App Portal Browser PDF capture listener
  useEffect(() => {
    if (typeof api.onPortalPdfCaptured !== 'function') return;
    return api.onPortalPdfCaptured(async (payload) => {
      if (!payload?.filePath) return;
      const res = await api.readCapturedPdf?.(payload.filePath);
      if (!res?.ok || !res.data) return;
      const targetFolderId = payload.folderId || (scope.type === 'folder' ? scope.id : null);
      enqueueBuffer({
        data: res.data,
        fileName: payload.fileName || res.fileName || 'captured.pdf',
        sourcePdfPath: payload.filePath,
        folderId: targetFolderId,
      });
    });
  }, [api, enqueueBuffer, scope]);

  const handleOpenPortalBrowser = useCallback(async () => {
    if (!api.isElectron || !api.openPortalBrowser) {
      toast(t('portalDesktopOnly'));
      return;
    }
    const r = await api.openPortalBrowser({
      folders: db.folders || [],
      bookmarks: settings.portalBookmarks || [],
      theme: themeName,
      lang,
    });
    if (r && !r.ok && r.error) toast(String(r.error).slice(0, 140));
  }, [api, db.folders, settings.portalBookmarks, themeName, lang, t, toast]);

  // Window-level PDF & .testpack drop (supports Smart Batch Auto-Router for 2+ PDFs)
  useEffect(() => {
    const over = (e) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
    };
    const drop = (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
      const files = Array.from(e.dataTransfer.files || []);
      if (!files.length) return;
      const folderId = scope.type === 'folder' ? scope.id : null;
      const pdfs = [];
      for (const f of files) {
        if (/\.(?:testpack|json)$/i.test(f.name)) {
          handleDropTestPackFile(f, folderId);
        } else if (view !== 'import') {
          pdfs.push(f);
        }
      }
      if (pdfs.length >= 2) {
        setBatchPdfModal({ files: pdfs, defaultFolderId: folderId });
      } else if (pdfs.length === 1) {
        enqueueFile(pdfs[0], { folderId });
      }
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [view, scope, enqueueFile, handleDropTestPackFile]);

  const startSession = (opts) => {
    setQuizFocusMode(false);
    setSession({ ...opts, sid: Date.now() });
    setResult(null);
    setView(opts.mode === 'flashcards' ? 'flashcards' : 'quiz');
  };

  const resumeSavedTest = (test) => {
    const saved = db.inProgressSessions?.[test.id];
    if (!saved) {
      setModal({ type: 'start', test });
      return;
    }
    const questions = reconstructResumedQuestions(test, saved);
    startSession({
      testId: test.id,
      sessionKey: test.id,
      testName: test.name,
      questions,
      mode: saved.mode || 'study',
      limitSec: saved.limitSec || 0,
      scoringOverride: saved.scoringOverride || null,
      initialIndex: saved.questionIndex || 0,
      initialAnswers: saved.answers || {},
      initialEliminated: saved.eliminatedOptions || {},
      initialFlaggedIndices: saved.flaggedIndices || [],
      initialElapsedSec: saved.elapsedSeconds || 0,
      shuffledOrder: saved.shuffledOrder || null,
      optionShuffleMaps: saved.optionShuffleMaps || null,
      kind: 'full',
    });
  };

  const startFlashcards = (opts) => {
    setQuizFocusMode(false);
    setSession({ ...opts, mode: 'flashcards', sid: Date.now() });
    setResult(null);
    setView('flashcards');
  };

  const openQuestionInTest = (test, questionIndex) => {
    if (!test?.questions?.length) return;
    startSession({
      testId: test.id,
      testName: test.name,
      questions: test.questions,
      mode: 'study',
      limitSec: 0,
      initialIndex: questionIndex,
      kind: 'full',
    });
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
    if (missing === total && total > 0) {
      enqueueTestEnrich(test, { mode: 'missing', onOpenSettings: () => setView('settings') });
    } else {
      setModal({ type: 'enrich', test, missingCount: missing });
    }
  };

  const onTestAction = (type, test, extra = {}) => {
    if (type === 'resume') {
      resumeSavedTest(test);
    } else if (type === 'edit') {
      navigateTo({ view: 'editor', editTestId: test.id });
    } else if (type === 'enrich') {
      requestEnrich(test);
    } else if (type === 'exportPack') {
      handleExportTestPack(test);
    } else {
      setModal({ type, test, ...extra });
    }
  };

  const onBulkAction = (type, ids, clearSelection) => {
    if (!Array.isArray(ids) || !ids.length) return;
    if (type === 'move') {
      setModal({ type: 'bulkMove', ids, clearSelection });
    } else if (type === 'mix') {
      setModal({ type: 'mixExam', initialTestIds: ids });
      clearSelection?.();
    } else if (type === 'exportPack') {
      const selected = db.tests.filter((x) => ids.includes(x.id));
      if (selected.length) handleExportMultiTestPack(selected);
    } else if (type === 'delete') {
      setModal({ type: 'bulkDelete', ids, clearSelection });
    }
  };

  const onFolderAction = (type, folder) => {
    if (type === 'newFolder') setModal({ type: 'newFolder', parentFolder: null });
    else if (type === 'newSubfolder') setModal({ type: 'newFolder', parentFolder: folder });
    else if (type === 'renameFolder') setModal({ type: 'renameFolder', folder });
    else if (type === 'colorFolder') setModal({ type: 'colorFolder', folder });
    else if (type === 'moveFolder') setModal({ type: 'moveFolder', folder });
    else if (type === 'deleteFolder') setModal({ type: 'deleteFolder', folder });
    else if (type === 'mixFolder') setModal({ type: 'mixExam', initialFolderId: folder?.id || null });
    else if (type === 'exportFolderPack' && folder) handleExportFolderPack(folder);
  };

  const sessionTest = (id) => db.tests.find((x) => x.id === id);
  const editTest = editTestId ? sessionTest(editTestId) : null;
  const inQuizOrCards = view === 'quiz' || view === 'flashcards';

  return (
    <div className={`flex h-screen flex-col ${c.bg} ${c.text}`}>
      {/* custom title bar (hidden in Focus / Fullscreen Exam Mode) */}
      {!(view === 'quiz' && quizFocusMode) && (
        <div className="drag flex h-10 flex-none items-center gap-2 pl-3 pr-40">
          {!inQuizOrCards && (
            <button
              onClick={() => {
                playClick();
                actions.setSettings({ sidebarCollapsed: !settings.sidebarCollapsed });
              }}
              title={settings.sidebarCollapsed ? t('expand') : t('collapse')}
              className={`no-drag rounded-lg p-1.5 ${c.ghostBtn}`}
            >
              <IconSidebar size={17} />
            </button>
          )}
          <AppLogo size={18} />
          <span className={`text-sm font-semibold ${c.text}`}>{t('appName')}</span>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {!inQuizOrCards && (
          <Sidebar
            view={view}
            scope={scope}
            setScope={(sc) => goDashboard(sc)}
            search={search}
            setSearch={setSearch}
            onOpenGlobalSearch={(initQ) => {
              setGlobalSearchInit(initQ ?? '');
              setGlobalSearchOpen(true);
            }}
            onOpenQuestionInTest={openQuestionInTest}
            onImport={() => openImport(null)}
            onOpenPortalBrowser={handleOpenPortalBrowser}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            onSettings={() => navigateTo({ view: 'settings' })}
            onNavigate={(nextView) => navigateTo({ view: nextView })}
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
              nav={nav}
              onReviewJob={(job) => openImport(job)}
              onTestAction={onTestAction}
              onFolderAction={onFolderAction}
              onBulkAction={onBulkAction}
              onOpenMixExam={(folderId) => setModal({ type: 'mixExam', initialFolderId: folderId })}
              onImportPackDialog={(folderId) => handleImportPackDialog(folderId)}
              onDropTestPackFile={handleDropTestPackFile}
              onBatchPdfFiles={(files, defaultFolderId) => setBatchPdfModal({ files, defaultFolderId })}
              onOpenCourses={() => navigateTo({ view: 'courses' })}
            />
          )}
          {view === 'starred' && (
            <QuestionBankView
              kind="starred"
              nav={nav}
              onStartPractice={startSession}
              onStartFlashcards={startFlashcards}
            />
          )}
          {view === 'mistakes' && (
            <QuestionBankView
              kind="mistakes"
              nav={nav}
              onStartPractice={startSession}
              onStartFlashcards={startFlashcards}
            />
          )}
          {view === 'stats' && (
            <StatisticsView
              nav={nav}
              onPracticeFolder={(folderId) => setModal({ type: 'mixExam', initialFolderId: folderId })}
            />
          )}
          {view === 'courses' && (
            <CoursesView
              nav={nav}
              onOpenFolder={(fid) => goDashboard({ type: 'folder', id: fid })}
            />
          )}
          {view === 'import' && (
            <ImportView
              key={importKey}
              reviewJob={reviewJob}
              defaultFolderId={scope.type === 'folder' ? scope.id : ''}
              goSettings={() => navigateTo({ view: 'settings' })}
              onCancel={() => goDashboard()}
              onQueued={(folderId) => goDashboard(folderId ? { type: 'folder', id: folderId } : { type: 'all' })}
              onDone={(_id, folderId) => {
                toast(t('saved'));
                goDashboard(folderId ? { type: 'folder', id: folderId } : { type: 'all' });
              }}
            />
          )}
          {view === 'editor' && editTest && (
            <TestEditorView key={editTest.id} test={editTest} nav={nav} onClose={() => goDashboard()} />
          )}
          {view === 'settings' && (
            <SettingsView
              nav={nav}
              onExportFullBackup={handleExportFullBackup}
              onImportBackup={() => handleImportPackDialog(null)}
              onRestoreAutoBackup={(content, name) => openParsedPackText(content, name, null)}
              updateStatus={updateStatus}
              onCheckUpdates={handleCheckUpdates}
              onOpenUpdateWebsite={handleOpenUpdateWebsite}
            />
          )}
          {view === 'quiz' && session && (
            <QuizView
              key={session.sid}
              session={session}
              onExit={() => goDashboard()}
              onRequestEnrich={requestEnrich}
              onRequestRescan={(tst) => setModal({ type: 'rescan', test: tst })}
              onFocusModeChange={setQuizFocusMode}
              onOpenShortcuts={() => setShortcutsOpen(true)}
              onFinish={(attempt, questions) => {
                setQuizFocusMode(false);
                if (session.testId) actions.addAttempt(session.testId, attempt);
                else actions.addMixAttempt(attempt);
                setResult({ attempt, questions, session, testId: session.testId || null });
                setView('results');
              }}
            />
          )}
          {view === 'flashcards' && session && (
            <FlashcardView
              key={session.sid}
              session={session}
              onExit={() => goDashboard()}
            />
          )}
          {view === 'results' && result && (
            <ResultsView
              result={{ ...result, testName: result.session.testName }}
              onDashboard={() => goDashboard()}
              onRetake={() => {
                if (result.session.testId) {
                  const tst = sessionTest(result.session.testId);
                  if (!tst) return goDashboard();
                  startSession({ ...result.session, questions: tst.questions, initialIndex: 0, kind: 'full' });
                } else {
                  startSession({ ...result.session, questions: result.questions, initialIndex: 0 });
                }
              }}
              onRetry={(subset) =>
                startSession({
                  ...result.session,
                  questions: subset,
                  mode: 'study',
                  limitSec: 0,
                  initialIndex: 0,
                  kind: 'retry',
                })
              }
            />
          )}
        </main>
      </div>

      {/* Non-intrusive Website-Redirect Update Banner */}
      {!inQuizOrCards && (
        <UpdateBanner
          status={updateStatus}
          dismissed={updateDismissed}
          onDismiss={() => setUpdateDismissed(true)}
          onOpenWebsite={handleOpenUpdateWebsite}
        />
      )}

      {/* Keyboard Shortcuts Guide Modal (?) */}
      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}

      {/* Smart Batch PDF Auto-Router Preview Modal (2+ PDFs dropped/picked) */}
      {batchPdfModal && (
        <BatchRouteModal
          files={batchPdfModal.files}
          defaultFolderId={batchPdfModal.defaultFolderId}
          onClose={() => setBatchPdfModal(null)}
          onConfirm={(routed) => {
            setBatchPdfModal(null);
            for (const item of routed) {
              enqueueFile(item.file, { folderId: item.targetFolderId });
            }
          }}
        />
      )}

      {/* Global Turkish-Aware Search Modal (Ctrl+K) */}
      {globalSearchOpen && (
        <GlobalSearchModal
          initialQuery={globalSearchInit}
          onOpenFolder={(fid) => {
            setSearch('');
            goDashboard({ type: 'folder', id: fid });
          }}
          onOpenTest={(tst) => setModal({ type: 'start', test: tst })}
          onOpenQuestionInTest={openQuestionInTest}
          onClose={() => setGlobalSearchOpen(false)}
        />
      )}

      {/* Test action modals */}
      {modal?.type === 'start' && (
        <ModeModal
          test={modal.test}
          savedSession={db.inProgressSessions?.[modal.test.id] || null}
          onResume={() => {
            const tst = modal.test;
            setModal(null);
            resumeSavedTest(tst);
          }}
          onClose={() => setModal(null)}
          onBegin={(mode, limitSec, scoringOverride, { shuffleQuestions, shuffleOptions } = {}) => {
            const tst = modal.test;
            actions.clearInProgressSession(tst.id);
            const { questions, shuffledOrder, optionShuffleMaps } = prepareRegularTestQuestions(tst, {
              shuffleQuestions,
              shuffleOptions,
            });
            setModal(null);
            startSession({
              testId: tst.id,
              sessionKey: mode === 'flashcards' ? null : tst.id,
              testName: tst.name,
              questions,
              mode,
              limitSec,
              scoringOverride,
              shuffledOrder,
              optionShuffleMaps,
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
      {modal?.type === 'textImport' && (
        <ManualTextImportModal
          title={modal.test.name}
          questions={modal.test.questions}
          editMode={modal.editMode}
          onClose={() => setModal(null)}
          onApply={(items, opts) => actions.mergeEnrichedQuestions(modal.test.id, items, opts)}
          onRemoveHints={(scope) => {
            const testId = modal.test.id;
            const snap = actions.removeTestHints(testId, scope);
            if (!snap) return;
            toast(scope === 'all' ? t('hintsAndExplRemoved') : t('hintsOnlyRemoved'), {
              duration: 6000,
              actionLabel: t('undo'),
              onAction: () => {
                actions.restoreTestHints(testId, snap);
                playStep();
                toast(t('undoneToast'));
              },
            });
          }}
        />
      )}
      {modal?.type === 'rescan' && (
        <RescanRepairModal
          test={modal.test}
          onClose={() => setModal(null)}
          onApply={(repairedList, opts) => actions.applyRescanRepairs(modal.test.id, repairedList, opts)}
        />
      )}
      {modal?.type === 'mixExam' && (
        <MixExamModal
          initialFolderId={modal.initialFolderId}
          initialTestIds={modal.initialTestIds}
          onClose={() => setModal(null)}
          onStart={startSession}
        />
      )}
      {modal?.type === 'importPack' && (
        <TestPackImportModal
          fileName={modal.fileName}
          parsed={modal.parsed}
          defaultFolderId={modal.defaultFolderId}
          onClose={() => setModal(null)}
          onImport={async (pack, opts) => {
            if (opts?.mode === 'replace') {
              await api.createAutoBackup?.('pre-destructive');
            }
            actions.importTestPack(pack, opts);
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
      {modal?.type === 'move' && (
        <HierarchicalMoveModal
          itemType="test"
          item={modal.test}
          onClose={() => setModal(null)}
          onMove={(targetFolderId) => actions.moveTest(modal.test.id, targetFolderId)}
        />
      )}
      {modal?.type === 'bulkMove' && (
        <HierarchicalMoveModal
          itemType="tests"
          count={modal.ids.length}
          onClose={() => setModal(null)}
          onMove={(targetFolderId) => {
            actions.moveTests(modal.ids, targetFolderId);
            const targetName = targetFolderId
              ? db.folders.find((f) => f.id === targetFolderId)?.name || t('folders')
              : t('unfiled');
            toast(t('movedItemsToast', { n: modal.ids.length, target: targetName }));
            modal.clearSelection?.();
          }}
        />
      )}
      {modal?.type === 'bulkDelete' && (
        <ConfirmModal
          title={t('deleteSelectedTitle')}
          message={t('deleteSelectedMsg', { n: modal.ids.length })}
          confirmLabel={t('delete')}
          onClose={() => setModal(null)}
          onConfirm={() => {
            actions.deleteTests(modal.ids);
            toast(t('deletedSelectedToast', { n: modal.ids.length }));
            modal.clearSelection?.();
          }}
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
          onSubmit={({ name, parentId, color, icon, iconColor }) => {
            const id = actions.addFolder(name, { parentId, color, icon, iconColor });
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
          onSelect={(appearance) => actions.updateFolderAppearance(modal.folder.id, appearance)}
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
          onDelete={async (deleteMode) => {
            if (deleteMode === 'delete_all') {
              await api.createAutoBackup?.('pre-destructive');
            }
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

function ModeModal({ test, savedSession, onResume, onClose, onBegin }) {
  const { c, t, lang, settings, actions, toast } = useApp();
  const initPreset = getExamPreset(settings.examPreset || 'custom');
  const [mode, setMode] = useState('study');
  const [presetId, setPresetId] = useState(initPreset.id);
  const [minutes, setMinutes] = useState(initPreset.minutes || Math.max(1, Math.round(test.questions.length * 1.0)));
  const [shuffleQ, setShuffleQ] = useState(!!settings.shuffleRegularQuestions);
  const [shuffleO, setShuffleO] = useState(!!settings.shuffleRegularOptions);

  const toggleShuffleQ = () => {
    playClick();
    const next = !shuffleQ;
    setShuffleQ(next);
    actions.setSettings({ shuffleRegularQuestions: next });
  };

  const toggleShuffleO = () => {
    playClick();
    const next = !shuffleO;
    setShuffleO(next);
    actions.setSettings({ shuffleRegularOptions: next });
  };

  const opts = [
    { id: 'study', title: t('studyMode'), desc: t('studyDesc'), icon: <IconBulb size={20} /> },
    { id: 'exam', title: t('examMode'), desc: t('examDesc'), icon: <IconClock size={20} /> },
    { id: 'flashcards', title: t('flashcardMode'), desc: t('flashcardDesc'), icon: <IconCards size={20} /> },
  ];

  const selectPreset = (id) => {
    playClick();
    setPresetId(id);
    const p = getExamPreset(id);
    if (p.minutes) setMinutes(p.minutes);
    else setMinutes(Math.max(1, Math.round(test.questions.length * 1.0)));
  };

  const makeDefault = () => {
    const p = getExamPreset(presetId);
    const patch = { examPreset: p.id };
    if (p.maxScore) patch.maxScore = p.maxScore;
    if (p.penaltyRule !== null) patch.penaltyRule = p.penaltyRule;
    actions.setSettings(patch);
    toast(t('presetSavedDefault', { name: lang === 'tr' ? p.nameTr : p.nameEn }));
  };

  const activePreset = getExamPreset(presetId);
  const scoringOverride =
    mode === 'exam' && activePreset.id !== 'custom' && activePreset.maxScore
      ? { maxScore: activePreset.maxScore, penaltyRule: activePreset.penaltyRule }
      : null;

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
          <Btn
            onClick={() =>
              onBegin(
                mode,
                mode === 'exam' ? Math.max(0, Number(minutes) || 0) * 60 : 0,
                scoringOverride,
                { shuffleQuestions: shuffleQ, shuffleOptions: shuffleO }
              )
            }
          >
            {savedSession ? t('startFreshBtn') : t('beginTest')}
          </Btn>
        </>
      }
    >
      {/* Resume Saved Progress Banner */}
      {savedSession && onResume && (
        <div className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 ${c.warnBox}`}>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold">
              {t('resumePromptTitle', {
                cur: Math.min(test.questions.length, (savedSession.questionIndex || 0) + 1),
                tot: test.questions.length,
              })}
            </div>
            <div className={`mt-0.5 text-[11px] ${c.sub}`}>
              {savedSession.mode === 'exam' ? t('examMode') : t('studyMode')} ·{' '}
              {t('resumeAnsweredCount', { n: savedSession.answeredCount || 0 })}
            </div>
          </div>
          <Btn className="!px-3.5 !py-1.5 text-xs" onClick={onResume}>
            <IconPlay size={12} /> {t('resumeFromWhereLeft')}
          </Btn>
        </div>
      )}

      <p className={`mb-3 text-sm ${c.sub}`}>{t('chooseMode')}</p>
      <div className="space-y-2.5">
        {opts.map((o) => (
          <button
            key={o.id}
            onClick={() => {
              playClick();
              setMode(o.id);
            }}
            className={`flex w-full items-start gap-3 rounded-2xl border-2 p-3.5 text-left ${
              mode === o.id ? c.selectedBox : `${c.border} ${c.bg}`
            }`}
          >
            <span className={`mt-0.5 ${mode === o.id ? c.primaryText : c.sub}`}>{o.icon}</span>
            <span>
              <span className={`block font-semibold ${c.text}`}>{o.title}</span>
              <span className={`block text-xs ${c.sub}`}>{o.desc}</span>
            </span>
          </button>
        ))}
      </div>

      {/* Regular Test Shuffle Toggles (persisted, works in Study, Exam & Flashcards) */}
      <div className="mt-4 flex flex-wrap gap-2">
        {[
          { on: shuffleQ, toggle: toggleShuffleQ, label: t('shuffleQuestions') },
          { on: shuffleO, toggle: toggleShuffleO, label: t('shuffleOptions') },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={item.toggle}
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
              item.on ? c.selectedBox : `${c.border} ${c.bg}`
            } ${c.text}`}
          >
            <span
              className={`flex h-4 w-4 items-center justify-center rounded border ${
                item.on ? `${c.primaryBg} border-transparent text-[#FFFFFF]` : `${c.border} ${c.card}`
              }`}
            >
              {item.on && <IconCheck size={11} />}
            </span>
            <IconShuffle size={12} className={item.on ? c.primaryText : c.sub} />
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      {mode === 'exam' && (
        <div className="mt-4 space-y-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className={`text-xs font-medium ${c.sub}`}>{t('examPresetsLabel')}</label>
              {presetId !== settings.examPreset && (
                <button
                  type="button"
                  onClick={makeDefault}
                  className={`text-xs font-medium hover:underline ${c.primaryText}`}
                >
                  {t('setAsDefault')}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EXAM_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={lang === 'tr' ? p.descTr : p.descEn}
                  onClick={() => selectPreset(p.id)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    presetId === p.id ? c.primaryBtn : c.outlineBtn
                  }`}
                >
                  {lang === 'tr' ? p.nameTr : p.nameEn}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={`mb-1 block text-xs font-medium ${c.sub}`}>{t('timeLimit')}</label>
            <input
              type="number"
              min="0"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className={`w-32 rounded-xl border px-3.5 py-2 text-sm outline-none ${c.input}`}
            />
          </div>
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
