import { useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { useImportQueue } from '../importQueue';
import { Menu, Btn, TopControls } from '../components/ui';
import { testMenuItems } from '../components/testMenu';
import { folderMenuItems } from '../components/folderMenu';
import {
  IconBulb,
  IconCheck,
  IconChevron,
  IconDots,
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
  IconUpload,
  IconX,
} from '../components/Icons';
import { playClick } from '../sound';
import {
  canMoveFolder,
  countSubtreeTests,
  DEFAULT_FOLDER_COLOR,
  fmt2,
  formatDate,
  getFolderAncestors,
  getTestHintCoverage,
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
  onReviewJob,
  onTestAction,
  onFolderAction,
  onOpenMixExam,
  onImportPackDialog,
  onDropTestPackFile,
}) {
  const { db, c, t, lang, settings, actions, scoring } = useApp();
  const { jobs, enrichJobs, enqueueFile, cancelJob, cancelEnrichJob, removeJob } = useImportQueue();
  const fileRef = useRef(null);
  const [hover, setHover] = useState(false);
  const [dragOverFolder, setDragOverFolder] = useState(null);

  const viewMode = settings.viewMode || 'cards';
  const sortBy = settings.sortBy || 'name';
  const sortDir = settings.sortDir || 'asc';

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

  // Tests visible in current scope
  const visibleTests = useMemo(() => {
    let list = db.tests;
    if (scope.type === 'folder' && currentFolder) {
      list = list.filter((x) => x.folderId === currentFolder.id);
    } else if (scope.type === 'unfiled') {
      list = list.filter((x) => !x.folderId);
    }
    if (q) list = list.filter((x) => x.name.toLowerCase().includes(q));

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
  }, [db.tests, scope.type, currentFolder, q, sortBy, sortDir, lang]);

  // Background import ghost cards visible in current scope
  const visibleJobs = jobs.filter((j) => {
    if (scope.type === 'folder') return j.folderId === scope.id;
    if (scope.type === 'unfiled') return !j.folderId;
    return true;
  });

  const pickFiles = (fileList) => {
    const arr = Array.from(fileList || []);
    for (const file of arr) {
      if (/\.(?:testpack|json)$/i.test(file.name)) {
        onDropTestPackFile?.(file, targetFolderId);
      } else {
        enqueueFile(file, { folderId: targetFolderId });
      }
    }
  };

  const createSample = () =>
    actions.addTest({
      name: t('sampleName'),
      folderId: scope.type === 'folder' ? scope.id : null,
      questions: sampleQuestions(lang),
    });

  const folderDropProps = (folderId) => ({
    onDragOver: (e) => {
      const types = e.dataTransfer.types;
      if (types.includes('text/test-id') || types.includes('text/folder-id')) {
        e.preventDefault();
        setDragOverFolder(folderId);
      }
    },
    onDragLeave: () => setDragOverFolder((cur) => (cur === folderId ? null : cur)),
    onDrop: (e) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOverFolder(null);
      const testId = e.dataTransfer.getData('text/test-id');
      if (testId) {
        actions.moveTest(testId, folderId);
        return;
      }
      const movingFolderId = e.dataTransfer.getData('text/folder-id');
      if (movingFolderId && canMoveFolder(db.folders, movingFolderId, folderId)) {
        actions.moveFolder(movingFolderId, folderId);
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

  const hasNothing = visibleFolders.length === 0 && visibleTests.length === 0 && visibleJobs.length === 0;
  const totalVisibleItems = visibleFolders.length + visibleTests.length;

  return (
    <div className="flex h-full flex-col">
      {/* Header + Breadcrumbs + Toolbar */}
      <header className="space-y-3 px-8 pb-4 pt-5">
        <div className="flex items-start justify-between gap-4">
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
                        className={`rounded-md px-1.5 py-0.5 ${
                          isLast ? `font-semibold ${c.text}` : c.ghostBtn
                        }`}
                      >
                        {anc.name}
                      </button>
                    </span>
                  );
                })}
              </nav>
            )}

            <div className="flex items-center gap-2.5">
              {currentFolder && (
                <span style={{ color: currentFolder.color || DEFAULT_FOLDER_COLOR }} className="flex flex-none">
                  <IconFolder size={24} />
                </span>
              )}
              <h1 className={`truncate text-2xl font-bold tracking-tight ${c.text}`}>{title}</h1>
            </div>
            <p className={`mt-0.5 text-sm ${c.sub}`}>
              {totalVisibleItems === 1 ? t('itemsCount1') : t('itemsCount', { n: totalVisibleItems })}
            </p>
          </div>
          <TopControls />
        </div>

        {/* Explorer Toolbar: New Folder/Subfolder + Mix Exam + Import Pack + Sort + 4-Mode View Switcher */}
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

      <div className="flex-1 overflow-y-auto px-8 pb-10">
        {/* PDF Dropzone */}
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
        ) : viewMode === 'details' ? (
          <DetailsView
            jobs={visibleJobs}
            folders={visibleFolders}
            tests={visibleTests}
            enrichJobs={enrichJobs}
            sortBy={sortBy}
            sortDir={sortDir}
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
                        dropProps={folderDropProps(folder.id)}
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
                        dropProps={folderDropProps(folder.id)}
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
                        dropProps={folderDropProps(folder.id)}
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
                    {visibleTests.map((test) => (
                      <TestListRow
                        key={test.id}
                        test={test}
                        enrichJob={enrichJobs[test.id]}
                        onCancelEnrich={() => cancelEnrichJob(test.id)}
                        onTestAction={onTestAction}
                      />
                    ))}
                  </div>
                ) : viewMode === 'tiles' ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                    {visibleTests.map((test) => (
                      <TestTile
                        key={test.id}
                        test={test}
                        enrichJob={enrichJobs[test.id]}
                        onCancelEnrich={() => cancelEnrichJob(test.id)}
                        onTestAction={onTestAction}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                    {visibleTests.map((test) => (
                      <TestCard
                        key={test.id}
                        test={test}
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
    </div>
  );
}

// ---------------------------------------------------------------------------
// Live AI Enrichment Inline Pill (shown directly on a test's Card/Tile/Row)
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

  // List-mode horizontal row skeleton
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

  // Cards / Tiles skeleton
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
// Folder Components (Cards, Tiles, List)
// ---------------------------------------------------------------------------
function folderMeta(db, folder, t) {
  const subs = db.folders.filter((f) => f.parentId === folder.id).length;
  const totalTests = countSubtreeTests(db.folders, db.tests, folder.id);
  const parts = [];
  if (subs > 0) parts.push(subs === 1 ? t('subfoldersCount1') : t('subfoldersCount', { n: subs }));
  parts.push(totalTests === 1 ? t('testsCount1') : t('testsCount', { n: totalTests }));
  return { subs, totalTests, summary: parts.join(' · ') };
}

function FolderCard({ folder, isDragOver, dropProps, onOpen, onAction }) {
  const { db, c, t } = useApp();
  const color = folder.color || DEFAULT_FOLDER_COLOR;
  const { summary } = folderMeta(db, folder, t);

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/folder-id', folder.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      {...dropProps}
      onClick={() => {
        playClick();
        onOpen();
      }}
      style={{ borderTopWidth: 2, borderTopColor: color }}
      className={`group flex cursor-pointer items-center gap-3.5 rounded-2xl border p-4 transition-colors ${
        isDragOver ? c.dropActive : `${c.card} ${c.border} ${c.borderHover}`
      }`}
    >
      <div
        style={{ backgroundColor: `${color}1F`, color }}
        className="flex h-11 w-11 flex-none items-center justify-center rounded-xl"
      >
        <IconFolder size={22} />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className={`truncate text-base font-semibold ${c.text}`} title={folder.name}>
          {folder.name}
        </h3>
        <div className={`mt-0.5 text-xs ${c.sub}`}>{summary}</div>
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
  );
}

function FolderTile({ folder, isDragOver, dropProps, onOpen, onAction }) {
  const { db, c, t } = useApp();
  const color = folder.color || DEFAULT_FOLDER_COLOR;
  const { summary } = folderMeta(db, folder, t);

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/folder-id', folder.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      {...dropProps}
      onClick={onOpen}
      style={{ borderLeftWidth: 3, borderLeftColor: color }}
      className={`group flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
        isDragOver ? c.dropActive : `${c.card} ${c.border} ${c.borderHover}`
      }`}
    >
      <div
        style={{ backgroundColor: `${color}1F`, color }}
        className="flex h-9 w-9 flex-none items-center justify-center rounded-lg"
      >
        <IconFolder size={19} />
      </div>
      <div className="min-w-0 flex-1">
        <div className={`truncate text-sm font-semibold ${c.text}`} title={folder.name}>
          {folder.name}
        </div>
        <div className={`truncate text-xs ${c.sub}`}>{summary}</div>
      </div>
      <Menu
        trigger={
          <span className={`block rounded-full p-1 opacity-0 group-hover:opacity-100 ${c.ghostBtn}`}>
            <IconDots size={16} />
          </span>
        }
        items={folderMenuItems(folder, t, onAction)}
      />
    </div>
  );
}

function FolderListRow({ folder, isDragOver, dropProps, onOpen, onAction }) {
  const { db, c, t } = useApp();
  const color = folder.color || DEFAULT_FOLDER_COLOR;
  const { summary } = folderMeta(db, folder, t);

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/folder-id', folder.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      {...dropProps}
      onClick={onOpen}
      className={`group flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors ${
        isDragOver ? c.dropActive : c.cardHover
      }`}
    >
      <span style={{ color }} className="flex flex-none">
        <IconFolder size={17} />
      </span>
      <span className={`min-w-0 flex-1 truncate text-sm font-medium ${c.text}`} title={folder.name}>
        {folder.name}
      </span>
      <span className={`text-xs ${c.sub}`}>{summary}</span>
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

// ---------------------------------------------------------------------------
// Test Components (Cards, Tiles, List)
// ---------------------------------------------------------------------------
function scoreTone(att, max, c) {
  if (!att) return c.sub;
  const ratio = max > 0 ? att.score / max : 0;
  return ratio >= 0.7 ? c.correctText : ratio >= 0.4 ? c.primaryText : c.wrongText;
}

function TestCard({ test, enrichJob, onCancelEnrich, onTestAction }) {
  const { db, c, t, lang, scoring } = useApp();
  const att = latestAttempt(test);
  const folder = db.folders.find((f) => f.id === test.folderId);
  const max = att?.maxScore ?? scoring.maxScore ?? 100;
  const scoreColor = scoreTone(att, max, c);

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
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`truncate text-base font-semibold ${c.text}`} title={test.name}>
              {test.name}
            </h3>
            <HintsBadge test={test} />
          </div>
          <div className={`mt-0.5 flex items-center gap-2 text-xs ${c.sub}`}>
            <span>{test.questions.length === 1 ? t('questionsCount1') : t('questionsCount', { n: test.questions.length })}</span>
            {folder && (
              <span className="flex items-center gap-1">
                ·
                <span style={{ color: folder.color || DEFAULT_FOLDER_COLOR }} className="inline-flex">
                  <IconFolder size={12} />
                </span>
                {folder.name}
              </span>
            )}
          </div>
          <EnrichBadge job={enrichJob} onCancel={onCancelEnrich} />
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
        <Btn onClick={() => onTestAction('start', test)}>
          <IconPlay size={13} /> {t('start')}
        </Btn>
      </div>
    </div>
  );
}

function TestTile({ test, enrichJob, onCancelEnrich, onTestAction }) {
  const { c, t, scoring } = useApp();
  const att = latestAttempt(test);
  const max = att?.maxScore ?? scoring.maxScore ?? 100;
  const scoreColor = scoreTone(att, max, c);
  const qLabel = test.questions.length === 1 ? t('questionsCount1') : t('questionsCount', { n: test.questions.length });

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/test-id', test.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => onTestAction('start', test)}
      className={`group flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors ${c.card} ${c.border} ${c.borderHover}`}
    >
      <div className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg ${c.cardAlt} ${c.primaryText}`}>
        <IconFile size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <div className={`truncate text-sm font-semibold ${c.text}`} title={test.name}>
            {test.name}
          </div>
          <HintsBadge test={test} />
        </div>
        {enrichJob ? (
          <EnrichBadge job={enrichJob} onCancel={onCancelEnrich} />
        ) : (
          <div className={`mt-0.5 flex items-center gap-1.5 truncate text-xs ${c.sub}`}>
            <span>{qLabel}</span>
            {att && (
              <>
                <span>·</span>
                <span className={`font-semibold tabular-nums ${scoreColor}`}>{fmt2(att.score)}</span>
              </>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-none items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={() => onTestAction('start', test)}
          title={t('start')}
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
          items={testMenuItems(test, t, onTestAction)}
        />
      </div>
    </div>
  );
}

function TestListRow({ test, enrichJob, onCancelEnrich, onTestAction }) {
  const { c, t, scoring } = useApp();
  const att = latestAttempt(test);
  const max = att?.maxScore ?? scoring.maxScore ?? 100;
  const scoreColor = scoreTone(att, max, c);
  const qLabel = test.questions.length === 1 ? t('questionsCount1') : t('questionsCount', { n: test.questions.length });

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/test-id', test.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => onTestAction('start', test)}
      className={`group flex cursor-pointer items-center gap-3 px-4 py-2.5 transition-colors ${c.cardHover}`}
    >
      <IconFile size={16} className={`flex-none ${c.primaryText}`} />
      <span className={`min-w-0 flex-1 truncate text-sm font-medium ${c.text}`} title={test.name}>
        {test.name}
      </span>
      <HintsBadge test={test} />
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
        <Menu
          trigger={
            <span className={`block rounded-full p-1 ${c.ghostBtn}`}>
              <IconDots size={16} />
            </span>
          }
          items={testMenuItems(test, t, onTestAction)}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Details View (Windows Explorer-Style Sortable Table)
// ---------------------------------------------------------------------------
function DetailsView({
  jobs,
  folders,
  tests,
  enrichJobs,
  sortBy,
  sortDir,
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
  const { db, c, t, lang } = useApp();
  const arrow = (col) => (sortBy === col ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '');

  return (
    <div className={`overflow-hidden rounded-2xl border ${c.card} ${c.border}`}>
      <table className="w-full border-collapse text-left text-sm">
        <thead>
          <tr className={`border-b text-xs font-semibold uppercase tracking-wider ${c.border} ${c.sub}`}>
            <th className="px-4 py-3">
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
          {/* Adaptive Row Skeletons for background PDF jobs */}
          {jobs.map((job) => {
            const { stageLabel, pct } = computeJobStage(job, t);
            return (
              <tr key={job.id} className={job.status === 'ready' ? c.correctBox : job.status === 'error' ? c.wrongBox : ''}>
                <td colSpan={6} className="px-4 py-2.5">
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

          {/* Folders always grouped cleanly above Tests */}
          {folders.map((folder) => {
            const color = folder.color || DEFAULT_FOLDER_COLOR;
            const { summary } = folderMeta(db, folder, t);
            return (
              <tr
                key={folder.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/folder-id', folder.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                {...folderDropProps(folder.id)}
                onClick={() => onOpenFolder(folder.id)}
                className={`cursor-pointer transition-colors ${
                  dragOverFolder === folder.id ? c.dropActive : c.cardHover
                }`}
              >
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span style={{ color }} className="flex flex-none">
                      <IconFolder size={17} />
                    </span>
                    <span className={`truncate font-medium ${c.text}`}>{folder.name}</span>
                  </div>
                </td>
                <td className={`hidden px-4 py-2.5 text-xs md:table-cell ${c.sub}`}>{t('typeFolder')}</td>
                <td className={`px-4 py-2.5 text-xs ${c.sub}`}>{summary}</td>
                <td className={`px-4 py-2.5 text-xs ${c.sub}`}>—</td>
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

          {/* Tests */}
          {tests.map((test) => {
            const att = latestAttempt(test);
            const max = att?.maxScore ?? scoring.maxScore ?? 100;
            const scoreColor = scoreTone(att, max, c);
            const ej = enrichJobs[test.id];
            return (
              <tr
                key={test.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/test-id', test.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onClick={() => onTestAction('start', test)}
                className={`cursor-pointer transition-colors ${c.cardHover}`}
              >
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <IconFile size={16} className={`flex-none ${c.primaryText}`} />
                    <span className={`truncate font-medium ${c.text}`}>{test.name}</span>
                    <HintsBadge test={test} />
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
                    <Btn className="!px-3 !py-1 text-xs" onClick={() => onTestAction('start', test)}>
                      <IconPlay size={11} /> {t('start')}
                    </Btn>
                    <Menu
                      trigger={
                        <span className={`inline-flex rounded-full p-1 ${c.ghostBtn}`}>
                          <IconDots size={16} />
                        </span>
                      }
                      items={testMenuItems(test, t, onTestAction)}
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
