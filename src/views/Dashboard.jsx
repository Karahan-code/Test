import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { useImportQueue } from '../importQueue';
import { Menu, Btn, TopControls } from '../components/ui';
import { NavButtons } from '../components/NavButtons';
import { GoalStrip } from '../components/GoalStrip';
import { GradeCalculatorCard } from '../components/GradeCalculatorCard';
import { FolderIcon } from '../components/FolderIcons';
import { hasInternalDrag, parseDragPayload } from '../components/Sidebar';
import { testMenuItems } from '../components/testMenu';
import { folderMenuItems } from '../components/folderMenu';
import {
  IconBulb,
  IconCheck,
  IconChevron,
  IconDots,
  IconDownload,
  IconFile,
  IconFolder,
  IconFolderPlus,
  IconGridLarge,
  IconHome,
  IconList,
  IconPackage,
  IconPlay,
  IconPlus,
  IconShuffle,
  IconSort,
  IconTable,
  IconTiles,
  IconTrash,
  IconUpload,
  IconX,
} from '../components/Icons';
import { playClick } from '../sound';
import {
  canMoveFolder,
  DEFAULT_FOLDER_COLOR,
  fmt2,
  formatDate,
  getFolderAncestors,
  getFolderFullPath,
  getFolderIconColor,
  getFolderProgressStats,
  getTestHintCoverage,
  hexToRgba,
  sampleQuestions,
} from '../utils';

export function latestAttempt(test) {
  const full = test.attempts.filter((a) => a.kind !== 'retry');
  const list = full.length ? full : test.attempts;
  return list.length ? list[list.length - 1] : null;
}

export function Dashboard({
  scope,
  setScope,
  search,
  nav,
  onReviewJob,
  onTestAction,
  onFolderAction,
  onBulkAction,
  onOpenMixExam,
  onImportPackDialog,
  onDropTestPackFile,
  onBatchPdfFiles,
  onOpenCourses,
}) {
  const { db, c, t, lang, settings, actions, scoring, themeName, toast } = useApp();
  const { jobs, enrichJobs, enqueueFile, cancelJob, cancelEnrichJob, removeJob } = useImportQueue();
  const fileRef = useRef(null);
  const [hover, setHover] = useState(false);
  const [dragOverFolder, setDragOverFolder] = useState(null);
  const [quickFilter, setQuickFilter] = useState('all'); // 'all' | 'unsolved' | 'completed' | 'with_hints'
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const lastClickedIdxRef = useRef(null);

  const viewMode = settings.viewMode || 'cards';
  const sortBy = settings.sortBy || 'name';
  const sortDir = settings.sortDir || 'asc';

  // Reset multi-select when changing scope or deleting tests
  useEffect(() => {
    setSelectedIds(new Set());
    lastClickedIdxRef.current = null;
  }, [scope.type, scope.id]);

  // Clear selection on Escape key
  useEffect(() => {
    if (selectedIds.size === 0) return;
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.querySelector('[data-modal]')) {
        setSelectedIds(new Set());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedIds.size]);

  const q = search.trim().toLowerCase();
  const currentFolder = scope.type === 'folder' ? db.folders.find((f) => f.id === scope.id) || null : null;
  const breadcrumbs = scope.type === 'folder' && currentFolder ? getFolderAncestors(db.folders, currentFolder.id) : [];

  let title = t('home');
  let targetFolderId = null;
  if (scope.type === 'folder' && currentFolder) {
    title = currentFolder.name;
    targetFolderId = currentFolder.id;
  } else if (scope.type === 'unfiled') {
    title = t('unfiled');
  }

  // Folders visible in current scope
  const visibleFolders = useMemo(() => {
    let list;
    if (q) {
      list = db.folders.filter((f) => f.name.toLowerCase().includes(q));
    } else if (scope.type === 'all') {
      list = db.folders.filter((f) => !f.parentId);
    } else if (scope.type === 'folder' && currentFolder) {
      list = db.folders.filter((f) => f.parentId === currentFolder.id);
    } else {
      list = [];
    }
    const dir = sortDir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (sortBy === 'date') {
        const da = new Date(a.createdAt || 0).getTime();
        const db2 = new Date(b.createdAt || 0).getTime();
        return (db2 - da) * dir;
      }
      return a.name.localeCompare(b.name, lang) * dir;
    });
  }, [db.folders, q, scope.type, currentFolder, sortBy, sortDir, lang]);

  // Base tests in scope (before quick filter chips, so chip counts stay accurate)
  const scopedTests = useMemo(() => {
    let list = db.tests;
    if (scope.type === 'folder' && currentFolder) {
      list = list.filter((x) => x.folderId === currentFolder.id);
    } else if (scope.type === 'unfiled') {
      list = list.filter((x) => !x.folderId);
    }
    if (q) list = list.filter((x) => x.name.toLowerCase().includes(q));
    return list;
  }, [db.tests, scope.type, currentFolder, q]);

  const filterCounts = useMemo(() => {
    let unsolved = 0;
    let completed = 0;
    let withHints = 0;
    for (const tst of scopedTests) {
      if (latestAttempt(tst)) completed++;
      else unsolved++;
      if (getTestHintCoverage(tst).hasAny) withHints++;
    }
    return { all: scopedTests.length, unsolved, completed, withHints };
  }, [scopedTests]);

  // Tests visible after applying quick filter chip + sort
  const visibleTests = useMemo(() => {
    let list = scopedTests;
    if (quickFilter === 'unsolved') list = list.filter((x) => !latestAttempt(x));
    else if (quickFilter === 'completed') list = list.filter((x) => !!latestAttempt(x));
    else if (quickFilter === 'with_hints') list = list.filter((x) => getTestHintCoverage(x).hasAny);

    const dir = sortDir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (sortBy === 'date') {
        const da = new Date(a.createdAt || 0).getTime();
        const db2 = new Date(b.createdAt || 0).getTime();
        return (db2 - da) * dir;
      }
      if (sortBy === 'score') {
        const sa = latestAttempt(a)?.score ?? -1;
        const sb = latestAttempt(b)?.score ?? -1;
        return (sb - sa) * dir;
      }
      return a.name.localeCompare(b.name, lang) * dir;
    });
  }, [scopedTests, quickFilter, sortBy, sortDir, lang]);

  // Prune any selected IDs that are no longer in db.tests
  const activeSelectedIds = useMemo(() => {
    if (selectedIds.size === 0) return [];
    const existing = new Set(db.tests.map((x) => x.id));
    return [...selectedIds].filter((id) => existing.has(id));
  }, [selectedIds, db.tests]);

  const toggleSelectTest = (testId, index, { shiftKey = false } = {}) => {
    playClick();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (shiftKey && lastClickedIdxRef.current !== null && index >= 0) {
        const start = Math.min(lastClickedIdxRef.current, index);
        const end = Math.max(lastClickedIdxRef.current, index);
        for (let i = start; i <= end; i++) {
          if (visibleTests[i]) next.add(visibleTests[i].id);
        }
      } else {
        if (next.has(testId)) next.delete(testId);
        else next.add(testId);
      }
      return next;
    });
    lastClickedIdxRef.current = index;
  };

  const handleTestCardClick = (e, test, index) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      e.preventDefault();
      e.stopPropagation();
      toggleSelectTest(test.id, index, { shiftKey: e.shiftKey });
      return;
    }
    if (activeSelectedIds.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      toggleSelectTest(test.id, index);
      return;
    }
    onTestAction('start', test);
  };

  const startTestDrag = (e, test) => {
    const ids = selectedIds.has(test.id) && activeSelectedIds.length > 1 ? activeSelectedIds : [test.id];
    const payload = ids.length > 1 ? { kind: 'tests', id: test.id, ids } : { kind: 'test', id: test.id, ids };
    e.dataTransfer.setData('application/x-test-drag', JSON.stringify(payload));
    e.dataTransfer.setData('text/test-id', test.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  const startFolderDrag = (e, folder) => {
    e.dataTransfer.setData('application/x-test-drag', JSON.stringify({ kind: 'folder', id: folder.id }));
    e.dataTransfer.setData('text/folder-id', folder.id);
    e.dataTransfer.effectAllowed = 'move';
  };

  // Background import ghost cards visible in current scope
  const visibleJobs = jobs.filter((j) => {
    if (scope.type === 'folder') return j.folderId === scope.id;
    if (scope.type === 'unfiled') return !j.folderId;
    return true;
  });

  const pickFiles = (fileList) => {
    const arr = Array.from(fileList || []);
    const pdfs = [];
    for (const file of arr) {
      if (/\.(?:testpack|json)$/i.test(file.name)) {
        onDropTestPackFile?.(file, targetFolderId);
      } else {
        pdfs.push(file);
      }
    }
    if (pdfs.length >= 2 && onBatchPdfFiles) {
      onBatchPdfFiles(pdfs, targetFolderId);
    } else {
      for (const pdf of pdfs) {
        enqueueFile(pdf, { folderId: targetFolderId });
      }
    }
  };

  const createSample = () =>
    actions.addTest({
      name: t('sampleName'),
      folderId: scope.type === 'folder' ? scope.id : null,
      questions: sampleQuestions(lang),
    });

  const folderDropProps = (folder) => ({
    onDragOver: (e) => {
      if (hasInternalDrag(e.dataTransfer)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dragOverFolder !== folder.id) setDragOverFolder(folder.id);
      }
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        setDragOverFolder((cur) => (cur === folder.id ? null : cur));
      }
    },
    onDrop: (e) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOverFolder(null);
      const payload = parseDragPayload(e.dataTransfer);
      if (!payload) return;
      if (payload.kind === 'tests' && Array.isArray(payload.ids) && payload.ids.length) {
        actions.moveTests(payload.ids, folder.id);
        setSelectedIds(new Set());
        playClick();
        toast(t('movedItemsToast', { n: payload.ids.length, target: folder.name }));
        return;
      }
      if (payload.kind === 'test' && payload.id) {
        actions.moveTest(payload.id, folder.id);
        playClick();
        toast(t('movedToFolderToast', { target: folder.name }));
        return;
      }
      if (payload.kind === 'folder' && payload.id) {
        if (!canMoveFolder(db.folders, payload.id, folder.id)) {
          toast(t('cannotMoveIntoSelf'));
          return;
        }
        actions.moveFolder(payload.id, folder.id);
        playClick();
        toast(t('movedToFolderToast', { target: folder.name }));
      }
    },
  });

  const toggleSortColumn = (col) => {
    if (sortBy === col) {
      actions.setSettings({ sortDir: sortDir === 'asc' ? 'desc' : 'asc' });
    } else {
      actions.setSettings({ sortBy: col, sortDir: 'asc' });
    }
  };

  const viewModes = [
    { id: 'cards', label: t('viewCards'), icon: <IconGridLarge size={15} /> },
    { id: 'tiles', label: t('viewTiles'), icon: <IconTiles size={15} /> },
    { id: 'list', label: t('viewList'), icon: <IconList size={15} /> },
    { id: 'details', label: t('viewDetails'), icon: <IconTable size={15} /> },
  ];

  const filterChips = [
    { id: 'all', label: t('filterAll'), count: filterCounts.all },
    { id: 'unsolved', label: t('filterUnsolved'), count: filterCounts.unsolved },
    { id: 'completed', label: t('filterCompleted'), count: filterCounts.completed },
    { id: 'with_hints', label: t('filterWithHints'), count: filterCounts.withHints },
  ];

  const showFullPath = scope.type === 'all' || !!q;
  const hasNothing = visibleFolders.length === 0 && visibleTests.length === 0 && visibleJobs.length === 0;
  const totalVisibleItems = visibleFolders.length + visibleTests.length;
  const isDark = themeName === 'dark';

  return (
    <div className="relative flex h-full flex-col">
      {/* Header + Nav Back/Forward + Breadcrumbs + Toolbar */}
      <header className="space-y-3 px-8 pb-4 pt-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <NavButtons nav={nav} />
            <div className="min-w-0 flex-1">
              {/* Interactive Breadcrumbs when inside a folder */}
              {scope.type === 'folder' && currentFolder && (
                <nav className={`mb-1 flex flex-wrap items-center gap-1 text-xs ${c.sub}`}>
                  <button
                    type="button"
                    onClick={() => setScope({ type: 'all' })}
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${c.ghostBtn}`}
                  >
                    <IconHome size={12} /> {t('home')}
                  </button>
                  {breadcrumbs.map((anc, idx) => {
                    const isLast = idx === breadcrumbs.length - 1;
                    return (
                      <span key={anc.id} className="inline-flex items-center gap-1">
                        <IconChevron size={11} className={c.sub} />
                        <button
                          type="button"
                          onClick={() => !isLast && setScope({ type: 'folder', id: anc.id })}
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 ${
                            isLast ? `font-semibold ${c.text}` : c.ghostBtn
                          }`}
                        >
                          <span style={{ color: getFolderIconColor(anc) }} className="inline-flex">
                            <FolderIcon icon={anc.icon} size={12} />
                          </span>
                          {anc.name}
                        </button>
                      </span>
                    );
                  })}
                </nav>
              )}

              <div className="flex items-center gap-2.5">
                {currentFolder && (
                  <span style={{ color: getFolderIconColor(currentFolder) }} className="flex flex-none">
                    <FolderIcon icon={currentFolder.icon} size={24} />
                  </span>
                )}
                <h1 className={`truncate text-2xl font-bold tracking-tight ${c.text}`}>{title}</h1>
              </div>
              <p className={`mt-0.5 text-sm ${c.sub}`}>
                {totalVisibleItems === 1 ? t('itemsCount1') : t('itemsCount', { n: totalVisibleItems })}
              </p>
            </div>
          </div>
          <TopControls />
        </div>

        {/* Explorer Toolbar: Actions + Quick Filter Chips + Sort + 4-Mode View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {scope.type !== 'unfiled' && (
              <Btn
                kind="outline"
                className="!px-3.5 !py-1.5 text-xs"
                onClick={() =>
                  onFolderAction(currentFolder ? 'newSubfolder' : 'newFolder', currentFolder || null)
                }
              >
                <IconFolderPlus size={15} /> {currentFolder ? t('newSubfolder') : t('newFolder')}
              </Btn>
            )}
            <Btn
              kind="outline"
              className="!px-3.5 !py-1.5 text-xs"
              disabled={db.tests.length === 0}
              onClick={() => onOpenMixExam?.(currentFolder ? currentFolder.id : null)}
            >
              <IconShuffle size={14} /> {t('mixExam')}
            </Btn>
            <Btn
              kind="outline"
              className="!px-3.5 !py-1.5 text-xs"
              onClick={() => onImportPackDialog?.(targetFolderId)}
            >
              <IconPackage size={14} /> {t('importPackToolbar')}
            </Btn>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Filter Chips */}
            {scopedTests.length > 0 && (
              <div className={`inline-flex flex-wrap items-center gap-1 rounded-xl border p-0.5 ${c.border} ${c.card}`}>
                {filterChips.map((chip) => {
                  const active = quickFilter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => {
                        playClick();
                        setQuickFilter(chip.id);
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        active ? c.primaryBtn : c.ghostBtn
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span className={`text-[10px] tabular-nums ${active ? 'opacity-90' : 'opacity-65'}`}>
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Sort Selector */}
            <div className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs ${c.border} ${c.card}`}>
              <IconSort size={14} className={c.sub} />
              <select
                value={sortBy}
                onChange={(e) => {
                  playClick();
                  actions.setSettings({ sortBy: e.target.value, sortDir: 'asc' });
                }}
                aria-label={t('sortLabel')}
                className={`bg-transparent text-xs font-medium outline-none ${c.text}`}
              >
                <option value="name" className={c.bg}>
                  {t('sortName')}
                </option>
                <option value="date" className={c.bg}>
                  {t('sortDate')}
                </option>
                <option value="score" className={c.bg}>
                  {t('sortScore')}
                </option>
              </select>
            </div>

            {/* Windows File Explorer-Style 4-Mode View Switcher */}
            <div
              className={`inline-flex items-center rounded-xl border p-0.5 ${c.border} ${c.card}`}
              role="group"
              aria-label="View mode"
            >
              {viewModes.map((vm) => {
                const active = viewMode === vm.id;
                return (
                  <button
                    key={vm.id}
                    type="button"
                    title={vm.label}
                    onClick={() => {
                      playClick();
                      actions.setSettings({ viewMode: vm.id });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active ? c.primaryBtn : c.ghostBtn
                    }`}
                  >
                    {vm.icon}
                    <span className="hidden xl:inline">{vm.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </header>

      <div className={`flex-1 overflow-y-auto px-8 ${activeSelectedIds.length > 0 ? 'pb-24' : 'pb-10'}`}>
        {/* Optional Exam Countdown & Daily Goal Strip on Home */}
        {scope.type === 'all' && !q && <GoalStrip />}

        {/* In-Folder Course Grade Calculator — ONLY at top of root course folders (hidden in subfolders & Unfiled) */}
        {scope.type === 'folder' && currentFolder && !currentFolder.parentId && !currentFolder.isDefault && (
          <GradeCalculatorCard folder={currentFolder} onOpenCourses={onOpenCourses} />
        )}

        {/* PDF / .testpack Dropzone */}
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
            pickFiles(e.dataTransfer.files);
          }}
          className={`mb-6 flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed px-6 py-4 transition-colors ${
            hover ? c.dropActive : `${c.border} ${c.cardHover}`
          }`}
        >
          <div className={`flex h-11 w-11 flex-none items-center justify-center rounded-xl ${c.cardAlt} ${c.primaryText}`}>
            <IconUpload size={20} />
          </div>
          <div>
            <div className={`text-sm font-semibold ${c.text}`}>{hover ? t('dropActive') : t('dropPdf')}</div>
            <div className={`text-xs ${c.sub}`}>{t('dropPdfSub')}</div>
          </div>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="application/pdf,.pdf,.testpack,application/json"
            className="hidden"
            onChange={(e) => {
              pickFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {hasNothing ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className={`mb-4 flex h-16 w-16 items-center justify-center rounded-2xl ${c.cardAlt} ${c.sub}`}>
              <IconFile size={30} />
            </div>
            <h3 className={`text-lg font-semibold ${c.text}`}>
              {q || quickFilter !== 'all' ? t('noResults') : t('emptyTitle')}
            </h3>
            {!q && quickFilter === 'all' && (
              <>
                <p className={`mt-1 max-w-sm text-sm ${c.sub}`}>{t('emptyMsg')}</p>
                <Btn kind="outline" className="mt-5" onClick={createSample}>
                  <IconPlus size={16} /> {t('createSample')}
                </Btn>
              </>
            )}
            {quickFilter !== 'all' && (
              <Btn kind="outline" className="mt-4" onClick={() => setQuickFilter('all')}>
                {t('filterAll')}
              </Btn>
            )}
          </div>
        ) : viewMode === 'details' ? (
          <DetailsView
            jobs={visibleJobs}
            folders={visibleFolders}
            tests={visibleTests}
            enrichJobs={enrichJobs}
            sortBy={sortBy}
            sortDir={sortDir}
            showFullPath={showFullPath}
            selectedIds={selectedIds}
            hasSelection={activeSelectedIds.length > 0}
            onToggleSelect={toggleSelectTest}
            onTestClick={handleTestCardClick}
            onStartTestDrag={startTestDrag}
            onStartFolderDrag={startFolderDrag}
            onToggleSort={toggleSortColumn}
            onOpenFolder={(id) => setScope({ type: 'folder', id })}
            onFolderAction={onFolderAction}
            onTestAction={onTestAction}
            onCancelJob={cancelJob}
            onRemoveJob={removeJob}
            onReviewJob={onReviewJob}
            onCancelEnrich={cancelEnrichJob}
            dragOverFolder={dragOverFolder}
            folderDropProps={folderDropProps}
            scoring={scoring}
          />
        ) : (
          <div className="space-y-6">
            {/* Ghost / Skeleton Jobs adapt cleanly to Cards, Tiles, or List */}
            {visibleJobs.length > 0 && (
              <div
                className={
                  viewMode === 'list'
                    ? `divide-y overflow-hidden rounded-2xl border ${c.card} ${c.border} ${c.divide}`
                    : viewMode === 'tiles'
                      ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4'
                      : 'grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3'
                }
              >
                {visibleJobs.map((job) => (
                  <GhostImportItem
                    key={job.id}
                    job={job}
                    compact={viewMode === 'list'}
                    tile={viewMode === 'tiles'}
                    onCancel={() => cancelJob(job.id)}
                    onDismiss={() => removeJob(job.id)}
                    onReview={() => onReviewJob(job)}
                  />
                ))}
              </div>
            )}

            {/* Folders Section (always above Tests) */}
            {visibleFolders.length > 0 && (
              <section>
                <h2 className={`mb-3 text-xs font-semibold uppercase tracking-wider ${c.sub}`}>
                  {t('folders')} ({visibleFolders.length})
                </h2>
                {viewMode === 'list' ? (
                  <div className={`divide-y overflow-hidden rounded-2xl border ${c.card} ${c.border} ${c.divide}`}>
                    {visibleFolders.map((folder) => (
                      <FolderListRow
                        key={folder.id}
                        folder={folder}
                        isDragOver={dragOverFolder === folder.id}
                        dropProps={folderDropProps(folder)}
                        onDragStart={(e) => startFolderDrag(e, folder)}
                        onOpen={() => setScope({ type: 'folder', id: folder.id })}
                        onAction={onFolderAction}
                      />
                    ))}
                  </div>
                ) : viewMode === 'tiles' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {visibleFolders.map((folder) => (
                      <FolderTile
                        key={folder.id}
                        folder={folder}
                        isDragOver={dragOverFolder === folder.id}
                        dropProps={folderDropProps(folder)}
                        onDragStart={(e) => startFolderDrag(e, folder)}
                        onOpen={() => setScope({ type: 'folder', id: folder.id })}
                        onAction={onFolderAction}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                    {visibleFolders.map((folder) => (
                      <FolderCard
                        key={folder.id}
                        folder={folder}
                        isDragOver={dragOverFolder === folder.id}
                        dropProps={folderDropProps(folder)}
                        onDragStart={(e) => startFolderDrag(e, folder)}
                        onOpen={() => setScope({ type: 'folder', id: folder.id })}
                        onAction={onFolderAction}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Tests Section */}
            {visibleTests.length > 0 && (
              <section>
                {visibleFolders.length > 0 && (
                  <h2 className={`mb-3 text-xs font-semibold uppercase tracking-wider ${c.sub}`}>
                    {t('testsLabel')} ({visibleTests.length})
                  </h2>
                )}
                {viewMode === 'list' ? (
                  <div className={`divide-y overflow-hidden rounded-2xl border ${c.card} ${c.border} ${c.divide}`}>
                    {visibleTests.map((test, idx) => (
                      <TestListRow
                        key={test.id}
                        test={test}
                        showFullPath={showFullPath}
                        selected={selectedIds.has(test.id)}
                        hasSelection={activeSelectedIds.length > 0}
                        onToggleSelect={(e) => {
                          e.stopPropagation();
                          toggleSelectTest(test.id, idx, { shiftKey: e.shiftKey });
                        }}
                        onRowClick={(e) => handleTestCardClick(e, test, idx)}
                        onDragStart={(e) => startTestDrag(e, test)}
                        enrichJob={enrichJobs[test.id]}
                        onCancelEnrich={() => cancelEnrichJob(test.id)}
                        onTestAction={onTestAction}
                      />
                    ))}
                  </div>
                ) : viewMode === 'tiles' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {visibleTests.map((test, idx) => (
                      <TestTile
                        key={test.id}
                        test={test}
                        showFullPath={showFullPath}
                        selected={selectedIds.has(test.id)}
                        hasSelection={activeSelectedIds.length > 0}
                        onToggleSelect={(e) => {
                          e.stopPropagation();
                          toggleSelectTest(test.id, idx, { shiftKey: e.shiftKey });
                        }}
                        onCardClick={(e) => handleTestCardClick(e, test, idx)}
                        onDragStart={(e) => startTestDrag(e, test)}
                        enrichJob={enrichJobs[test.id]}
                        onCancelEnrich={() => cancelEnrichJob(test.id)}
                        onTestAction={onTestAction}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                    {visibleTests.map((test, idx) => (
                      <TestCard
                        key={test.id}
                        test={test}
                        showFullPath={showFullPath}
                        selected={selectedIds.has(test.id)}
                        hasSelection={activeSelectedIds.length > 0}
                        onToggleSelect={(e) => {
                          e.stopPropagation();
                          toggleSelectTest(test.id, idx, { shiftKey: e.shiftKey });
                        }}
                        onCardClick={(e) => handleTestCardClick(e, test, idx)}
                        onDragStart={(e) => startTestDrag(e, test)}
                        enrichJob={enrichJobs[test.id]}
                        onCancelEnrich={() => cancelEnrichJob(test.id)}
                        onTestAction={onTestAction}
                      />
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      {/* Floating Multi-Select Bulk Action Bar */}
      {activeSelectedIds.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex justify-center px-4">
          <div
            className={`slide-up pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border px-4 py-2.5 shadow-2xl ${
              isDark
                ? 'border-[#3C4043] bg-[#1E1F22] shadow-[#00000099]'
                : 'border-[#DADCE0] bg-[#FFFFFF] shadow-[#0000002B]'
            }`}
          >
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${c.selectedBox} ${c.primaryText}`}>
              {t('selectedCount', { n: activeSelectedIds.length })}
            </span>
            <Btn
              kind="outline"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onBulkAction?.('move', activeSelectedIds, () => setSelectedIds(new Set()))}
            >
              <IconFolder size={14} /> {t('bulkMove')}
            </Btn>
            <Btn
              kind="outline"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onBulkAction?.('mix', activeSelectedIds, () => setSelectedIds(new Set()))}
            >
              <IconShuffle size={14} /> {t('mixExam')}
            </Btn>
            <Btn
              kind="outline"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onBulkAction?.('exportPack', activeSelectedIds, () => setSelectedIds(new Set()))}
            >
              <IconDownload size={14} /> {t('exportPackMenu')}
            </Btn>
            <Btn
              kind="danger"
              className="!px-3 !py-1.5 text-xs"
              onClick={() => onBulkAction?.('delete', activeSelectedIds, () => setSelectedIds(new Set()))}
            >
              <IconTrash size={14} /> {t('delete')}
            </Btn>
            <button
              type="button"
              onClick={() => {
                playClick();
                setSelectedIds(new Set());
              }}
              className={`ml-1 rounded-full px-2.5 py-1 text-xs font-medium ${c.ghostBtn}`}
            >
              {t('clearSelection')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Selection Checkbox Helper
// ---------------------------------------------------------------------------
function SelectBox({ checked, visible, onClick }) {
  const { c, t } = useApp();
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('selectTest')}
      aria-label={t('selectTest')}
      className={`flex h-5 w-5 flex-none items-center justify-center rounded-md border transition-all duration-150 ${
        checked
          ? `${c.primaryBg} border-transparent text-[#FFFFFF] opacity-100`
          : `${c.border} ${c.bg} ${visible ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`
      }`}
    >
      {checked && <IconCheck size={12} />}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Live AI Enrichment Inline Pill
// ---------------------------------------------------------------------------
function EnrichBadge({ job, onCancel, compact = false }) {
  const { c, t } = useApp();
  if (!job) return null;
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${c.hintBox} ${c.hintText} ${
        compact ? '' : 'mt-2'
      }`}
    >
      <span className={`h-3 w-3 flex-none rounded-full border-2 spin ${c.border} ${c.spinnerTop}`} />
      <span className="truncate">{t('aiEnrichRunningCard', { done: job.done || 0, total: job.total || 0 })}</span>
      <button
        type="button"
        onClick={onCancel}
        title={t('cancel')}
        className={`rounded-full p-0.5 hover:opacity-80 ${c.text}`}
      >
        <IconX size={12} />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Adaptive Ghost / Skeleton Card or Row for Background PDF Imports
// ---------------------------------------------------------------------------
function computeJobStage(job, t) {
  const p = job.progress || {};
  let stageLabel = t('stageReading');
  let pct = 28;
  if (job.stage === 'reading') {
    if (p.total > 1 && p.current > 0) {
      stageLabel = t('stageReadingPage', { cur: p.current, tot: p.total });
      pct = Math.max(15, Math.min(92, Math.round((p.current / p.total) * 100)));
    } else {
      stageLabel = t('stageReading');
      pct = 32;
    }
  } else if (job.stage === 'ai_extract') {
    if (p.total > 1 && p.current > 0) {
      stageLabel = t('stageAiExtractPart', { cur: p.current, tot: p.total });
      pct = Math.max(25, Math.min(88, Math.round((p.current / p.total) * 85)));
    } else {
      stageLabel = t('stageAiExtract');
      pct = 50;
    }
  } else if (job.stage === 'verifying') {
    stageLabel = t('stageVerifying', { cur: p.current || 1, tot: p.total || 1 });
    pct = p.total ? Math.max(70, Math.min(97, Math.round(70 + (p.current / p.total) * 27))) : 85;
  } else if (job.stage === 'enriching') {
    stageLabel = t('stageEnriching', { done: p.done || 0, total: p.total || 0 });
    pct = p.total ? Math.max(30, Math.min(96, Math.round((p.done / p.total) * 100))) : 70;
  }
  return { stageLabel, pct };
}

function GhostImportItem({ job, compact, tile, onCancel, onDismiss, onReview }) {
  const { c, t } = useApp();
  const { stageLabel, pct } = computeJobStage(job, t);

  if (compact) {
    if (job.status === 'ready') {
      const res = job.result || {};
      return (
        <div className={`flex items-center gap-3 px-4 py-2.5 ${c.correctBox}`}>
          <span className={`flex h-6 w-6 flex-none items-center justify-center rounded-full text-[#FFFFFF] ${c.correctBg}`}>
            <IconCheck size={14} />
          </span>
          <span className={`min-w-0 flex-1 truncate text-sm font-semibold ${c.text}`}>
            {res.title || job.fileName.replace(/\.pdf$/i, '')}
          </span>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${c.badgeFree}`}>
            {t('readyToReview')}
          </span>
          <Btn className="!px-3 !py-1 text-xs" onClick={onReview}>
            {t('reviewAndSave')}
          </Btn>
          <button onClick={onDismiss} className={`rounded-full p-1 ${c.ghostBtn}`}>
            <IconX size={15} />
          </button>
        </div>
      );
    }
    if (job.status === 'error') {
      return (
        <div className={`flex items-center gap-3 px-4 py-2.5 ${c.wrongBox}`}>
          <IconX size={16} className={c.wrongText} />
          <span className={`min-w-0 flex-1 truncate text-sm ${c.text}`}>
            {job.fileName} — <span className={c.wrongText}>{job.error}</span>
          </span>
          <button onClick={onDismiss} className={`rounded-full p-1 ${c.ghostBtn}`}>
            <IconX size={15} />
          </button>
        </div>
      );
    }
    return (
      <div className={`flex items-center gap-3 px-4 py-2.5 ${c.card}`}>
        <div className={`h-4 w-4 flex-none rounded-full border-2 spin ${c.border} ${c.spinnerTop}`} />
        <span className={`min-w-0 flex-1 truncate text-sm font-medium ${c.text}`}>{job.fileName}</span>
        <span className={`text-xs font-medium ${c.primaryText}`}>{stageLabel}</span>
        <div className={`hidden h-1.5 w-28 overflow-hidden rounded-full sm:block ${c.track}`}>
          <div className={`h-full rounded-full transition-all duration-500 ${c.primaryBg}`} style={{ width: `${pct}%` }} />
        </div>
        <button onClick={onCancel} className={`rounded-full border px-2.5 py-0.5 text-xs ${c.outlineBtn}`}>
          {t('cancel')}
        </button>
      </div>
    );
  }

  if (job.status === 'ready') {
    const res = job.result || {};
    const booklets = res.booklets?.length || 1;
    const qCount = res.questions?.length || 0;
    return (
      <div className={`pop flex flex-col rounded-2xl border ${tile ? 'p-3.5' : 'p-5'} ${c.correctBox}`}>
        <div className="flex items-start gap-3">
          <div className={`flex ${tile ? 'h-9 w-9' : 'h-10 w-10'} flex-none items-center justify-center rounded-xl text-[#FFFFFF] ${c.correctBg}`}>
            <IconCheck size={tile ? 17 : 20} />
          </div>
          <div className="min-w-0 flex-1">
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${c.badgeFree}`}>
              {t('readyToReview')}
            </span>
            <h3 className={`mt-1 truncate text-sm font-semibold ${c.text}`} title={job.fileName}>
              {res.title || job.fileName.replace(/\.pdf$/i, '')}
            </h3>
            <div className={`mt-0.5 text-xs ${c.sub}`}>
              {t('parsedCount', { n: qCount })}
              {booklets > 1 ? ` · ${t('bookletFound', { n: booklets })}` : ''}
            </div>
          </div>
          <button onClick={onDismiss} title={t('dismiss')} className={`rounded-full p-1 ${c.ghostBtn}`}>
            <IconX size={15} />
          </button>
        </div>
        <div className={`mt-3 flex items-center justify-end gap-2 border-t pt-3 ${c.border}`}>
          <Btn kind="outline" className="!px-3 !py-1 text-xs" onClick={onDismiss}>
            {t('discard')}
          </Btn>
          <Btn className="!px-3.5 !py-1 text-xs" onClick={onReview}>
            {t('reviewAndSave')}
          </Btn>
        </div>
      </div>
    );
  }

  if (job.status === 'error') {
    return (
      <div className={`pop flex flex-col rounded-2xl border ${tile ? 'p-3.5' : 'p-5'} ${c.wrongBox}`}>
        <div className="flex items-start gap-3">
          <div className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl text-[#FFFFFF] ${c.wrongBg}`}>
            <IconX size={17} />
          </div>
          <div className="min-w-0 flex-1">
            <div className={`text-xs font-bold uppercase tracking-wide ${c.wrongText}`}>{t('importFailed')}</div>
            <h3 className={`mt-0.5 truncate text-sm font-semibold ${c.text}`} title={job.fileName}>
              {job.fileName}
            </h3>
            <p className={`mt-1 line-clamp-2 text-xs ${c.sub}`}>{job.error}</p>
          </div>
          <button onClick={onDismiss} title={t('dismiss')} className={`rounded-full p-1 ${c.ghostBtn}`}>
            <IconX size={15} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`pop flex flex-col rounded-2xl border ${tile ? 'p-3.5' : 'p-5'} ${c.card} ${c.primaryBorder}`}>
      <div className="flex items-start gap-3">
        <div className={`flex ${tile ? 'h-9 w-9' : 'h-10 w-10'} flex-none items-center justify-center rounded-xl ${c.cardAlt}`}>
          <div className={`h-5 w-5 rounded-full border-2 spin ${c.border} ${c.spinnerTop}`} />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className={`truncate text-sm font-semibold ${c.text}`} title={job.fileName}>
            {job.fileName}
          </h3>
          <div className={`mt-0.5 text-xs font-medium ${c.primaryText}`}>{stageLabel}</div>
        </div>
        <button onClick={onCancel} className={`rounded-full border px-2.5 py-1 text-xs font-medium ${c.outlineBtn}`}>
          {t('cancel')}
        </button>
      </div>
      {!tile && (
        <div className="mt-4 space-y-2">
          <div className="shimmer-bar h-2.5 w-3/4 rounded-full" />
          <div className="shimmer-bar h-2.5 w-1/2 rounded-full" />
        </div>
      )}
      <div className={`mt-3.5 h-1.5 w-full overflow-hidden rounded-full ${c.track}`}>
        <div className={`h-full rounded-full transition-all duration-500 ${c.primaryBg}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Folder Components with Custom Icons, Progress Bar & Color-Matched Hover Glow
// ---------------------------------------------------------------------------
function folderMeta(db, folder, t, maxScore) {
  const subs = db.folders.filter((f) => f.parentId === folder.id).length;
  const stats = getFolderProgressStats(db.folders, db.tests, folder.id, maxScore);
  const parts = [];
  if (subs > 0) parts.push(subs === 1 ? t('subfoldersCount1') : t('subfoldersCount', { n: subs }));
  parts.push(stats.totalTests === 1 ? t('testsCount1') : t('testsCount', { n: stats.totalTests }));
  const progressParts = [];
  if (stats.totalTests > 0) {
    progressParts.push(t('folderSolvedProgress', { solved: stats.solvedTests, total: stats.totalTests }));
    if (stats.avgScore !== null) {
      progressParts.push(t('folderAvgScore', { score: fmt2(stats.avgScore) }));
    }
  }
  return {
    subs,
    ...stats,
    summary: parts.join(' · '),
    progressText: progressParts.join(' · '),
  };
}

function FolderCard({ folder, isDragOver, dropProps, onDragStart, onOpen, onAction }) {
  const { db, c, t, scoring, themeName } = useApp();
  const [hovered, setHovered] = useState(false);
  const isDark = themeName === 'dark';
  const color = folder.color || DEFAULT_FOLDER_COLOR;
  const iconColor = getFolderIconColor(folder);
  const meta = folderMeta(db, folder, t, scoring.maxScore);
  const active = hovered || isDragOver;

  const baseBorder = isDark ? '#2D2F33' : '#DADCE0';
  const cardStyle = {
    borderTopWidth: 2,
    borderTopColor: color,
    borderRightColor: active ? hexToRgba(color, 0.72) : baseBorder,
    borderBottomColor: active ? hexToRgba(color, 0.72) : baseBorder,
    borderLeftColor: active ? hexToRgba(color, 0.72) : baseBorder,
    boxShadow: isDragOver
      ? `0 0 0 2px ${hexToRgba(color, 0.5)}, 0 10px 26px -4px ${hexToRgba(color, 0.25)}`
      : hovered
        ? `0 10px 26px -6px ${hexToRgba(color, isDark ? 0.22 : 0.18)}`
        : 'none',
    backgroundImage: active
      ? `linear-gradient(135deg, ${hexToRgba(color, isDark ? 0.1 : 0.06)} 0%, ${hexToRgba(color, 0.01)} 100%)`
      : 'none',
  };

  return (
    <div
      draggable
      onDragStart={onDragStart}
      {...dropProps}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => {
        playClick();
        onOpen();
      }}
      style={cardStyle}
      className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border p-4 transition-all duration-200 ease-out ${
        active ? '-translate-y-0.5' : ''
      } ${c.card}`}
    >
      <div className="flex items-center gap-3.5">
        <div
          style={{ backgroundColor: hexToRgba(color, active ? 0.2 : 0.13), color: iconColor }}
          className={`flex h-11 w-11 flex-none items-center justify-center rounded-xl transition-transform duration-200 ease-out ${
            active ? 'scale-105' : ''
          }`}
        >
          <FolderIcon icon={folder.icon} size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className={`truncate text-base font-semibold ${c.text}`} title={folder.name}>
              {folder.name}
            </h3>
            {isDragOver && (
              <span
                style={{ backgroundColor: color, color: '#FFFFFF' }}
                className="flex-none rounded-full px-2 py-0.5 text-[10px] font-bold"
              >
                {t('moveHere')}
              </span>
            )}
          </div>
          <div className={`mt-0.5 truncate text-xs ${c.sub}`}>{meta.summary}</div>
          {meta.progressText && (
            <div className={`mt-0.5 truncate text-[11px] font-medium tabular-nums ${c.sub}`}>
              {meta.progressText}
            </div>
          )}
        </div>
        <Menu
          trigger={
            <span className={`block rounded-full p-1.5 ${c.ghostBtn}`}>
              <IconDots size={18} />
            </span>
          }
          items={folderMenuItems(folder, t, onAction)}
        />
      </div>

      {/* Sleek 3px folder progress bar tinted in folder HEX along bottom edge */}
      {meta.totalTests > 0 && (
        <div className={`absolute inset-x-0 bottom-0 h-[3px] ${isDark ? 'bg-[#26282C]' : 'bg-[#ECEEF0]'}`}>
          <div
            style={{ width: `${Math.round(meta.progressPct)}%`, backgroundColor: color }}
            className="h-full transition-all duration-500 ease-out"
          />
        </div>
      )}
    </div>
  );
}

function FolderTile({ folder, isDragOver, dropProps, onDragStart, onOpen, onAction }) {
  const { db, c, t, scoring, themeName } = useApp();
  const [hovered, setHovered] = useState(false);
  const isDark = themeName === 'dark';
  const color = folder.color || DEFAULT_FOLDER_COLOR;
  const iconColor = getFolderIconColor(folder);
  const meta = folderMeta(db, folder, t, scoring.maxScore);
  const active = hovered || isDragOver;

  const baseBorder = isDark ? '#2D2F33' : '#DADCE0';
  const tileStyle = {
    borderLeftWidth: 3,
    borderLeftColor: color,
    borderTopColor: active ? hexToRgba(color, 0.7) : baseBorder,
    borderRightColor: active ? hexToRgba(color, 0.7) : baseBorder,
    borderBottomColor: active ? hexToRgba(color, 0.7) : baseBorder,
    boxShadow: isDragOver
      ? `0 0 0 2px ${hexToRgba(color, 0.5)}, 0 8px 20px -4px ${hexToRgba(color, 0.24)}`
      : hovered
        ? `0 8px 22px -6px ${hexToRgba(color, isDark ? 0.22 : 0.18)}`
        : 'none',
    backgroundImage: active
      ? `linear-gradient(135deg, ${hexToRgba(color, isDark ? 0.1 : 0.06)} 0%, ${hexToRgba(color, 0.01)} 100%)`
      : 'none',
  };

  return (
    <div
      draggable
      onDragStart={onDragStart}
      {...dropProps}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => {
        playClick();
        onOpen();
      }}
      style={tileStyle}
      className={`group relative flex cursor-pointer items-center gap-3 overflow-hidden rounded-xl border px-3.5 py-3 transition-all duration-200 ease-out ${
        active ? '-translate-y-0.5' : ''
      } ${c.card}`}
    >
      <div
        style={{ backgroundColor: hexToRgba(color, active ? 0.2 : 0.13), color: iconColor }}
        className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg transition-transform duration-200 ease-out ${
          active ? 'scale-105' : ''
        }`}
      >
        <FolderIcon icon={folder.icon} size={19} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <div className={`truncate text-sm font-semibold ${c.text}`} title={folder.name}>
            {folder.name}
          </div>
          {isDragOver && (
            <span
              style={{ backgroundColor: color, color: '#FFFFFF' }}
              className="flex-none rounded-full px-1.5 py-0.5 text-[9px] font-bold"
            >
              {t('moveHere')}
            </span>
          )}
        </div>
        <div className={`truncate text-xs ${c.sub}`}>
          {meta.progressText || meta.summary}
        </div>
      </div>
      <Menu
        trigger={
          <span className={`block rounded-full p-1 opacity-0 transition-opacity group-hover:opacity-100 ${c.ghostBtn}`}>
            <IconDots size={16} />
          </span>
        }
        items={folderMenuItems(folder, t, onAction)}
      />
      {meta.totalTests > 0 && (
        <div className={`absolute inset-x-0 bottom-0 h-[3px] ${isDark ? 'bg-[#26282C]' : 'bg-[#ECEEF0]'}`}>
          <div
            style={{ width: `${Math.round(meta.progressPct)}%`, backgroundColor: color }}
            className="h-full transition-all duration-500 ease-out"
          />
        </div>
      )}
    </div>
  );
}

function FolderListRow({ folder, isDragOver, dropProps, onDragStart, onOpen, onAction }) {
  const { db, c, t, scoring, themeName } = useApp();
  const [hovered, setHovered] = useState(false);
  const isDark = themeName === 'dark';
  const color = folder.color || DEFAULT_FOLDER_COLOR;
  const iconColor = getFolderIconColor(folder);
  const meta = folderMeta(db, folder, t, scoring.maxScore);
  const active = hovered || isDragOver;

  return (
    <div
      draggable
      onDragStart={onDragStart}
      {...dropProps}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={() => {
        playClick();
        onOpen();
      }}
      style={{
        backgroundColor: active ? hexToRgba(color, isDark ? 0.12 : 0.08) : 'transparent',
        boxShadow: isDragOver ? `inset 3px 0 0 ${color}` : hovered ? `inset 3px 0 0 ${hexToRgba(color, 0.8)}` : 'none',
      }}
      className="group flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-all duration-200 ease-out"
    >
      <span
        style={{ color: iconColor }}
        className={`flex flex-none transition-transform duration-200 ${active ? 'scale-110' : ''}`}
      >
        <FolderIcon icon={folder.icon} size={17} />
      </span>
      <span className={`min-w-0 flex-1 truncate text-sm font-medium ${c.text}`} title={folder.name}>
        {folder.name}
      </span>
      {isDragOver ? (
        <span
          style={{ backgroundColor: color, color: '#FFFFFF' }}
          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
        >
          {t('moveHere')}
        </span>
      ) : (
        <span className={`text-xs ${c.sub}`}>
          {meta.summary}
          {meta.progressText ? ` · ${meta.progressText}` : ''}
        </span>
      )}
      <Menu
        trigger={
          <span className={`block rounded-full p-1 ${c.ghostBtn}`}>
            <IconDots size={16} />
          </span>
        }
        items={folderMenuItems(folder, t, onAction)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hints Available Pill Badge (Cards, Tiles, List, Details)
// ---------------------------------------------------------------------------
function HintsBadge({ test }) {
  const { t, themeName } = useApp();
  const cov = getTestHintCoverage(test);
  if (!cov.hasAny) return null;
  const isDark = themeName === 'dark';
  const cls = cov.full
    ? isDark
      ? 'bg-[#132218] text-[#34A853] border-[#1F4D2E]'
      : 'bg-[#E6F4EA] text-[#1E8E3E] border-[#B7DFC4]'
    : isDark
      ? 'bg-[#162235] text-[#60A5FA] border-[#243B5E]'
      : 'bg-[#E8F0FE] text-[#1967D2] border-[#AECBFA]';

  const label = cov.full
    ? t('hintsReadyBadge')
    : t('hintsPartialBadge', { covered: cov.covered, total: cov.total });
  const tip = t('hintsCoverageTooltip', { hints: cov.hints, expl: cov.explanations, total: cov.total });

  return (
    <span
      title={tip}
      className={`inline-flex flex-none items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cls}`}
    >
      <IconBulb size={10} />
      <span>{label}</span>
    </span>
  );
}

function InProgressBadge({ test }) {
  const { db, t, themeName } = useApp();
  const saved = db.inProgressSessions?.[test.id];
  if (!saved) return null;
  const isDark = themeName === 'dark';
  const cur = Math.min(test.questions.length, (saved.questionIndex || 0) + 1);
  const tot = test.questions.length || saved.totalQuestions || 1;
  return (
    <span
      className={`inline-flex flex-none items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
        isDark
          ? 'border-[#6B4F12] bg-[#2A2310] text-[#FBBF24]'
          : 'border-[#FCD34D] bg-[#FEF3C7] text-[#B45309]'
      }`}
    >
      {t('inProgressBadge', { cur, tot })}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Test Components (Cards, Tiles, List) — Full Folder Path + Multi-Select
// ---------------------------------------------------------------------------
function scoreTone(att, max, c) {
  if (!att) return c.sub;
  const ratio = max > 0 ? att.score / max : 0;
  return ratio >= 0.7 ? c.correctText : ratio >= 0.4 ? c.primaryText : c.wrongText;
}

function TestFolderPathPill({ folderId, showFullPath }) {
  const { db } = useApp();
  const info = getFolderFullPath(db.folders, folderId);
  if (!info) return null;
  const label = showFullPath ? info.path : info.ancestors[info.ancestors.length - 1]?.name;
  if (!label) return null;
  return (
    <span className="inline-flex min-w-0 items-center gap-1 truncate" title={info.path}>
      <span>·</span>
      <span style={{ color: info.rootIconColor }} className="inline-flex flex-none">
        <FolderIcon icon={info.rootIcon} size={12} />
      </span>
      <span className="truncate">{label}</span>
    </span>
  );
}

function TestCard({
  test,
  showFullPath,
  selected,
  hasSelection,
  onToggleSelect,
  onCardClick,
  onDragStart,
  enrichJob,
  onCancelEnrich,
  onTestAction,
}) {
  const { db, c, t, lang, scoring } = useApp();
  const att = latestAttempt(test);
  const max = att?.maxScore ?? scoring.maxScore ?? 100;
  const scoreColor = scoreTone(att, max, c);
  const hasSaved = !!db.inProgressSessions?.[test.id];

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onClick={onCardClick}
      className={`group relative flex cursor-pointer flex-col rounded-2xl border p-5 transition-all duration-150 ${
        selected ? `${c.selectedBox}` : `${c.card} ${c.border} ${c.borderHover}`
      }`}
    >
      {/* Top-left hover / active multi-select checkbox */}
      <div className="absolute left-3 top-3 z-10">
        <SelectBox checked={selected} visible={hasSelection} onClick={onToggleSelect} />
      </div>

      <div className="flex items-start gap-3">
        <div className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl ${c.cardAlt} ${c.primaryText}`}>
          <IconFile size={20} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`truncate text-base font-semibold ${c.text}`} title={test.name}>
              {test.name}
            </h3>
            <HintsBadge test={test} />
            <InProgressBadge test={test} />
          </div>
          <div className={`mt-0.5 flex items-center gap-1.5 text-xs ${c.sub}`}>
            <span className="flex-none">
              {test.questions.length === 1 ? t('questionsCount1') : t('questionsCount', { n: test.questions.length })}
            </span>
            <TestFolderPathPill folderId={test.folderId} showFullPath={showFullPath} />
          </div>
          <EnrichBadge job={enrichJob} onCancel={onCancelEnrich} />
        </div>
        <div onClick={(e) => e.stopPropagation()}>
          <Menu
            trigger={
              <span className={`block rounded-full p-1.5 ${c.ghostBtn}`}>
                <IconDots size={18} />
              </span>
            }
            items={testMenuItems(test, t, onTestAction, { hasInProgress: hasSaved })}
          />
        </div>
      </div>

      <div className={`mt-4 flex items-end justify-between border-t pt-4 ${c.border}`}>
        <div>
          <div className={`text-[11px] font-medium uppercase tracking-wider ${c.sub}`}>{t('latestScore')}</div>
          {att ? (
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className={`text-2xl font-bold ${scoreColor}`}>{fmt2(att.score)}</span>
              <span className={`text-xs ${c.sub}`}>
                / {max} · {formatDate(att.date, lang)}
              </span>
            </div>
          ) : (
            <div className={`mt-1 text-sm ${c.sub}`}>{t('noAttempts')}</div>
          )}
        </div>
        <Btn
          onClick={(e) => {
            e.stopPropagation();
            onTestAction(hasSaved ? 'resume' : 'start', test);
          }}
        >
          <IconPlay size={13} /> {hasSaved ? t('resumeTestBtn') : t('start')}
        </Btn>
      </div>
    </div>
  );
}

function TestTile({
  test,
  showFullPath,
  selected,
  hasSelection,
  onToggleSelect,
  onCardClick,
  onDragStart,
  enrichJob,
  onCancelEnrich,
  onTestAction,
}) {
  const { db, c, t, scoring } = useApp();
  const att = latestAttempt(test);
  const max = att?.maxScore ?? scoring.maxScore ?? 100;
  const scoreColor = scoreTone(att, max, c);
  const qLabel = test.questions.length === 1 ? t('questionsCount1') : t('questionsCount', { n: test.questions.length });
  const hasSaved = !!db.inProgressSessions?.[test.id];

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onClick={onCardClick}
      className={`group relative flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-all duration-150 ${
        selected ? c.selectedBox : `${c.card} ${c.border} ${c.borderHover}`
      }`}
    >
      <div className="absolute left-2 top-2 z-10">
        <SelectBox checked={selected} visible={hasSelection} onClick={onToggleSelect} />
      </div>

      <div className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${c.cardAlt} ${c.primaryText}`}>
        <IconFile size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className={`truncate text-sm font-semibold ${c.text}`} title={test.name}>
            {test.name}
          </div>
          <HintsBadge test={test} />
          <InProgressBadge test={test} />
        </div>
        {enrichJob ? (
          <EnrichBadge job={enrichJob} onCancel={onCancelEnrich} />
        ) : (
          <div className={`mt-0.5 flex items-center gap-1.5 truncate text-xs ${c.sub}`}>
            <span className="flex-none">{qLabel}</span>
            {att && (
              <>
                <span>·</span>
                <span className={`flex-none font-semibold tabular-nums ${scoreColor}`}>{fmt2(att.score)}</span>
              </>
            )}
            {showFullPath && <TestFolderPathPill folderId={test.folderId} showFullPath />}
          </div>
        )}
      </div>
      <div className="flex flex-none items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onTestAction(hasSaved ? 'resume' : 'start', test)}
          title={hasSaved ? t('resumeTestBtn') : t('start')}
          className={`flex h-7 w-7 items-center justify-center rounded-full opacity-0 transition-opacity group-hover:opacity-100 ${c.primaryBtn}`}
        >
          <IconPlay size={11} />
        </button>
        <Menu
          trigger={
            <span className={`block rounded-full p-1 ${c.ghostBtn}`}>
              <IconDots size={16} />
            </span>
          }
          items={testMenuItems(test, t, onTestAction, { hasInProgress: hasSaved })}
        />
      </div>
    </div>
  );
}

function TestListRow({
  test,
  showFullPath,
  selected,
  hasSelection,
  onToggleSelect,
  onRowClick,
  onDragStart,
  enrichJob,
  onCancelEnrich,
  onTestAction,
}) {
  const { db, c, t, scoring } = useApp();
  const att = latestAttempt(test);
  const max = att?.maxScore ?? scoring.maxScore ?? 100;
  const scoreColor = scoreTone(att, max, c);
  const qLabel = test.questions.length === 1 ? t('questionsCount1') : t('questionsCount', { n: test.questions.length });
  const hasSaved = !!db.inProgressSessions?.[test.id];

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onClick={onRowClick}
      className={`group flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors ${
        selected ? c.selectedBox : c.cardHover
      }`}
    >
      <SelectBox checked={selected} visible={hasSelection} onClick={onToggleSelect} />
      <IconFile size={16} className={`flex-none ${c.primaryText}`} />
      <span className={`min-w-0 flex-1 truncate text-sm font-medium ${c.text}`} title={test.name}>
        {test.name}
      </span>
      {showFullPath && (
        <span className={`hidden max-w-[260px] truncate text-xs md:inline-flex ${c.sub}`}>
          <TestFolderPathPill folderId={test.folderId} showFullPath />
        </span>
      )}
      <HintsBadge test={test} />
      <InProgressBadge test={test} />
      {enrichJob ? (
        <EnrichBadge job={enrichJob} onCancel={onCancelEnrich} compact />
      ) : (
        <>
          <span className={`hidden text-xs sm:inline ${c.sub}`}>{qLabel}</span>
          {att && (
            <span className={`w-16 text-right text-xs font-bold tabular-nums ${scoreColor}`}>
              {fmt2(att.score)}
            </span>
          )}
        </>
      )}
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        {hasSaved && (
          <Btn className="!px-2.5 !py-0.5 text-[11px]" onClick={() => onTestAction('resume', test)}>
            <IconPlay size={10} /> {t('resumeTestBtn')}
          </Btn>
        )}
        <Menu
          trigger={
            <span className={`block rounded-full p-1 ${c.ghostBtn}`}>
              <IconDots size={16} />
            </span>
          }
          items={testMenuItems(test, t, onTestAction, { hasInProgress: hasSaved })}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Details View (Windows Explorer-Style Sortable Table with Multi-Select & Custom Icons)
// ---------------------------------------------------------------------------
function DetailsView({
  jobs,
  folders,
  tests,
  enrichJobs,
  sortBy,
  sortDir,
  showFullPath,
  selectedIds,
  hasSelection,
  onToggleSelect,
  onTestClick,
  onStartTestDrag,
  onStartFolderDrag,
  onToggleSort,
  onOpenFolder,
  onFolderAction,
  onTestAction,
  onCancelJob,
  onRemoveJob,
  onReviewJob,
  onCancelEnrich,
  dragOverFolder,
  folderDropProps,
  scoring,
}) {
  const { db, c, t, lang, themeName } = useApp();
  const isDark = themeName === 'dark';
  const arrow = (col) => (sortBy === col ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '');

  return (
    <div className={`overflow-hidden rounded-2xl border ${c.card} ${c.border}`}>
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className={`border-b text-xs font-semibold uppercase tracking-wider ${c.border} ${c.sub}`}>
            <th className="w-10 px-3 py-3" />
            <th className="px-3 py-3">
              <button type="button" onClick={() => onToggleSort('name')} className="uppercase hover:underline">
                {t('colName')}
                {arrow('name')}
              </button>
            </th>
            <th className="hidden px-4 py-3 md:table-cell">{t('colType')}</th>
            <th className="px-4 py-3">{t('colItems')}</th>
            <th className="px-4 py-3">
              <button type="button" onClick={() => onToggleSort('score')} className="uppercase hover:underline">
                {t('colScore')}
                {arrow('score')}
              </button>
            </th>
            <th className="hidden px-4 py-3 lg:table-cell">
              <button type="button" onClick={() => onToggleSort('date')} className="uppercase hover:underline">
                {t('colDate')}
                {arrow('date')}
              </button>
            </th>
            <th className="px-4 py-3 text-right">{t('colActions')}</th>
          </tr>
        </thead>
        <tbody className={`divide-y ${c.divide}`}>
          {jobs.map((job) => {
            const { stageLabel, pct } = computeJobStage(job, t);
            return (
              <tr key={job.id} className={job.status === 'ready' ? c.correctBox : job.status === 'error' ? c.wrongBox : ''}>
                <td colSpan={7} className="px-4 py-2.5">
                  {job.status === 'ready' ? (
                    <div className="flex items-center gap-3">
                      <span className={`flex h-5 w-5 flex-none items-center justify-center rounded-full text-[#FFFFFF] ${c.correctBg}`}>
                        <IconCheck size={12} />
                      </span>
                      <span className={`min-w-0 flex-1 truncate font-semibold ${c.text}`}>
                        {job.result?.title || job.fileName.replace(/\.pdf$/i, '')}
                      </span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${c.badgeFree}`}>
                        {t('readyToReview')}
                      </span>
                      <Btn className="!px-3 !py-1 text-xs" onClick={() => onReviewJob(job)}>
                        {t('reviewAndSave')}
                      </Btn>
                      <button onClick={() => onRemoveJob(job.id)} className={`rounded-full p-1 ${c.ghostBtn}`}>
                        <IconX size={15} />
                      </button>
                    </div>
                  ) : job.status === 'error' ? (
                    <div className="flex items-center gap-3">
                      <IconX size={15} className={c.wrongText} />
                      <span className={`min-w-0 flex-1 truncate text-xs ${c.wrongText}`}>
                        {job.fileName}: {job.error}
                      </span>
                      <button onClick={() => onRemoveJob(job.id)} className={`rounded-full p-1 ${c.ghostBtn}`}>
                        <IconX size={15} />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <div className={`h-4 w-4 flex-none rounded-full border-2 spin ${c.border} ${c.spinnerTop}`} />
                      <span className={`min-w-0 flex-1 truncate font-medium ${c.text}`}>{job.fileName}</span>
                      <span className={`text-xs font-medium ${c.primaryText}`}>{stageLabel}</span>
                      <div className={`h-1.5 w-28 overflow-hidden rounded-full ${c.track}`}>
                        <div className={`h-full rounded-full ${c.primaryBg}`} style={{ width: `${pct}%` }} />
                      </div>
                      <button onClick={() => onCancelJob(job.id)} className={`rounded-full border px-2.5 py-0.5 text-xs ${c.outlineBtn}`}>
                        {t('cancel')}
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}

          {folders.map((folder) => {
            const color = folder.color || DEFAULT_FOLDER_COLOR;
            const iconColor = getFolderIconColor(folder);
            const meta = folderMeta(db, folder, t, scoring.maxScore);
            const isOver = dragOverFolder === folder.id;
            return (
              <tr
                key={folder.id}
                draggable
                onDragStart={(e) => onStartFolderDrag(e, folder)}
                {...folderDropProps(folder)}
                onClick={() => onOpenFolder(folder.id)}
                style={isOver ? { backgroundColor: hexToRgba(color, isDark ? 0.16 : 0.1) } : undefined}
                className={`cursor-pointer transition-colors ${isOver ? '' : c.cardHover}`}
              >
                <td className="px-3 py-2.5" />
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span style={{ color: iconColor }} className="flex flex-none">
                      <FolderIcon icon={folder.icon} size={17} />
                    </span>
                    <span className={`truncate font-medium ${c.text}`}>{folder.name}</span>
                    {isOver && (
                      <span
                        style={{ backgroundColor: color, color: '#FFFFFF' }}
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                      >
                        {t('moveHere')}
                      </span>
                    )}
                  </div>
                </td>
                <td className={`hidden px-4 py-2.5 text-xs md:table-cell ${c.sub}`}>{t('typeFolder')}</td>
                <td className={`px-4 py-2.5 text-xs ${c.sub}`}>{meta.summary}</td>
                <td className={`px-4 py-2.5 text-xs tabular-nums ${c.sub}`}>
                  {meta.avgScore !== null ? fmt2(meta.avgScore) : '—'}
                </td>
                <td className={`hidden px-4 py-2.5 text-xs lg:table-cell ${c.sub}`}>
                  {folder.createdAt ? formatDate(folder.createdAt, lang) : '—'}
                </td>
                <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                  <Menu
                    trigger={
                      <span className={`inline-flex rounded-full p-1 ${c.ghostBtn}`}>
                        <IconDots size={16} />
                      </span>
                    }
                    items={folderMenuItems(folder, t, onFolderAction)}
                  />
                </td>
              </tr>
            );
          })}

          {tests.map((test, idx) => {
            const att = latestAttempt(test);
            const max = att?.maxScore ?? scoring.maxScore ?? 100;
            const scoreColor = scoreTone(att, max, c);
            const ej = enrichJobs[test.id];
            const isSel = selectedIds.has(test.id);
            const hasSaved = !!db.inProgressSessions?.[test.id];
            return (
              <tr
                key={test.id}
                draggable
                onDragStart={(e) => onStartTestDrag(e, test)}
                onClick={(e) => onTestClick(e, test, idx)}
                className={`group cursor-pointer transition-colors ${isSel ? c.selectedBox : c.cardHover}`}
              >
                <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                  <SelectBox
                    checked={isSel}
                    visible={hasSelection}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(test.id, idx, { shiftKey: e.shiftKey });
                    }}
                  />
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <IconFile size={16} className={`flex-none ${c.primaryText}`} />
                    <span className={`truncate font-medium ${c.text}`}>{test.name}</span>
                    {showFullPath && (
                      <span className={`hidden text-xs xl:inline-flex ${c.sub}`}>
                        <TestFolderPathPill folderId={test.folderId} showFullPath />
                      </span>
                    )}
                    <HintsBadge test={test} />
                    <InProgressBadge test={test} />
                    {ej && <EnrichBadge job={ej} onCancel={() => onCancelEnrich(test.id)} compact />}
                  </div>
                </td>
                <td className={`hidden px-4 py-2.5 text-xs md:table-cell ${c.sub}`}>{t('typeTest')}</td>
                <td className={`px-4 py-2.5 text-xs ${c.sub}`}>
                  {test.questions.length === 1 ? t('questionsCount1') : t('questionsCount', { n: test.questions.length })}
                </td>
                <td className="px-4 py-2.5 text-xs">
                  {att ? (
                    <span className={`font-bold tabular-nums ${scoreColor}`}>
                      {fmt2(att.score)} <span className={`font-normal ${c.sub}`}>/ {max}</span>
                    </span>
                  ) : (
                    <span className={c.sub}>—</span>
                  )}
                </td>
                <td className={`hidden px-4 py-2.5 text-xs lg:table-cell ${c.sub}`}>
                  {formatDate(att?.date || test.createdAt, lang)}
                </td>
                <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="inline-flex items-center gap-1.5">
                    <Btn className="!px-3 !py-1 text-xs" onClick={() => onTestAction(hasSaved ? 'resume' : 'start', test)}>
                      <IconPlay size={11} /> {hasSaved ? t('resumeTestBtn') : t('start')}
                    </Btn>
                    <Menu
                      trigger={
                        <span className={`inline-flex rounded-full p-1 ${c.ghostBtn}`}>
                          <IconDots size={16} />
                        </span>
                      }
                      items={testMenuItems(test, t, onTestAction, { hasInProgress: hasSaved })}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
