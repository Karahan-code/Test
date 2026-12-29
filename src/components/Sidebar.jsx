import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../i18n';
import { useImportQueue } from '../importQueue';
import { Menu } from './ui';
import {
  IconAlertCircle,
  IconBarChart,
  IconChevron,
  IconChevronsUpDown,
  IconDots,
  IconFile,
  IconFolder,
  IconFolderPlus,
  IconGlobe,
  IconGraduationCap,
  IconHelpCircle,
  IconHome,
  IconSearch,
  IconSettings,
  IconStar,
  IconUpload,
  IconX,
} from './Icons';
import { FolderIcon } from './FolderIcons';
import { testMenuItems } from './testMenu';
import { folderMenuItems } from './folderMenu';
import { playClick } from '../sound';
import { runGlobalSearch } from '../search';
import {
  canMoveFolder,
  countSubtreeTests,
  DEFAULT_FOLDER_COLOR,
  getFolderAncestors,
  getFolderIconColor,
  hexToRgba,
} from '../utils';

const MIN_WIDTH = 220;
const MAX_WIDTH = 420;
const DEFAULT_WIDTH = 260;

export function parseDragPayload(dataTransfer) {
  try {
    const raw = dataTransfer.getData('application/x-test-drag');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.kind) return parsed;
    }
  } catch {
    /* fallback below */
  }
  const testId = dataTransfer.getData('text/test-id');
  if (testId) return { kind: 'test', id: testId, ids: [testId] };
  const folderId = dataTransfer.getData('text/folder-id');
  if (folderId) return { kind: 'folder', id: folderId };
  return null;
}

export function hasInternalDrag(dataTransfer) {
  const types = Array.from(dataTransfer?.types || []);
  return (
    types.includes('application/x-test-drag') ||
    types.includes('text/test-id') ||
    types.includes('text/folder-id')
  );
}

export function Sidebar({
  scope,
  setScope,
  search,
  setSearch,
  onOpenGlobalSearch,
  onOpenQuestionInTest,
  onImport,
  onOpenPortalBrowser,
  onOpenShortcuts,
  onSettings,
  onNavigate,
  onTestAction,
  onFolderAction,
  onOpenJobs,
  view,
}) {
  const { db, c, t, actions, settings, toast } = useApp();
  const { runningCount, readyCount, enrichCount } = useImportQueue();
  const collapsed = !!settings.sidebarCollapsed;
  const savedWidth = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Number(settings.sidebarWidth) || DEFAULT_WIDTH));

  const [dragWidth, setDragWidth] = useState(null);
  const [resizing, setResizing] = useState(false);
  const [dragOver, setDragOver] = useState(null);
  const dragWidthRef = useRef(savedWidth);

  const expandedIds = useMemo(
    () => new Set(Array.isArray(settings.expandedFolderIds) ? settings.expandedFolderIds : []),
    [settings.expandedFolderIds]
  );

  // When navigating into a nested folder from Dashboard/Breadcrumb, expand its ancestors WITHOUT collapsing other open folders
  useEffect(() => {
    if (view === 'dashboard' && scope.type === 'folder' && scope.id) {
      const chain = getFolderAncestors(db.folders, scope.id);
      if (chain.length) {
        const missing = chain.map((f) => f.id).filter((id) => !expandedIds.has(id));
        if (missing.length) {
          actions.setExpandedFolderIds([...expandedIds, ...missing]);
        }
      }
    }
  }, [view, scope.type, scope.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Resizable drag handle lifecycle (220px–420px, double-click resets to 260px)
  const startResize = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = savedWidth;
    dragWidthRef.current = startW;
    setResizing(true);
    setDragWidth(startW);

    const onMove = (ev) => {
      const next = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(startW + (ev.clientX - startX))));
      dragWidthRef.current = next;
      setDragWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setResizing(false);
      setDragWidth(null);
      actions.setSettings({ sidebarWidth: dragWidthRef.current });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const resetWidth = () => {
    playClick();
    actions.setSettings({ sidebarWidth: DEFAULT_WIDTH });
  };

  const { starredCount, mistakeCount } = useMemo(() => {
    let starred = 0;
    let mistakes = 0;
    const stats = db.questionStats || {};
    for (const tst of db.tests) {
      for (const qq of tst.questions || []) {
        if (qq.starred) starred++;
        const st = stats[qq.id];
        if (st && st.wrongCount > 0 && !st.mastered) mistakes++;
      }
    }
    return { starredCount: starred, mistakeCount: mistakes };
  }, [db.tests, db.questionStats]);

  const q = search.trim();
  const globalRes = useMemo(() => (q ? runGlobalSearch(db, q, { maxQuestions: 12 }) : null), [db, q]);

  const childrenOf = (parentId) =>
    db.folders
      .filter((f) => (f.parentId || null) === parentId)
      .sort((a, b) => a.name.localeCompare(b.name));

  const testsDirectlyIn = (folderId) =>
    db.tests
      .filter((x) => (x.folderId || null) === folderId)
      .sort((a, b) => a.name.localeCompare(b.name));

  const unfiled = testsDirectlyIn(null);
  const rootFolders = childrenOf(null);

  const allExpandableIds = useMemo(() => [...db.folders.map((f) => f.id), '__unfiled'], [db.folders]);
  const anyExpanded = allExpandableIds.some((id) => expandedIds.has(id));

  const handleExpandCollapseAll = () => {
    playClick();
    if (anyExpanded) {
      actions.setExpandedFolderIds([]);
    } else {
      actions.setExpandedFolderIds(allExpandableIds);
    }
  };

  const onDropOnFolder = (e, targetFolderId, targetLabel) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(null);
    const payload = parseDragPayload(e.dataTransfer);
    if (!payload) return;

    if (payload.kind === 'tests' && Array.isArray(payload.ids) && payload.ids.length) {
      actions.moveTests(payload.ids, targetFolderId);
      playClick();
      toast(t('movedItemsToast', { n: payload.ids.length, target: targetLabel }));
      return;
    }
    if (payload.kind === 'test' && payload.id) {
      actions.moveTest(payload.id, targetFolderId);
      playClick();
      toast(t('movedToFolderToast', { target: targetLabel }));
      return;
    }
    if (payload.kind === 'folder' && payload.id) {
      if (!canMoveFolder(db.folders, payload.id, targetFolderId)) {
        toast(t('cannotMoveIntoSelf'));
        return;
      }
      actions.moveFolder(payload.id, targetFolderId);
      playClick();
      toast(t('movedToFolderToast', { target: targetLabel }));
    }
  };

  const dndHandlers = (key, targetFolderId, targetLabel) => ({
    onDragOver: (e) => {
      if (hasInternalDrag(e.dataTransfer)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dragOver !== key) setDragOver(key);
      }
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        setDragOver((d) => (d === key ? null : d));
      }
    },
    onDrop: (e) => onDropOnFolder(e, targetFolderId, targetLabel),
  });

  const testRow = (test, showFolder) => (
    <div
      key={test.id}
      draggable
      onDragStart={(e) => {
        const data = JSON.stringify({ kind: 'test', id: test.id, ids: [test.id] });
        e.dataTransfer.setData('application/x-test-drag', data);
        e.dataTransfer.setData('text/test-id', test.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={`group flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pl-3 pr-1.5 text-sm transition-colors ${c.sideHover} ${c.text}`}
      onClick={() => {
        playClick();
        onTestAction('start', test);
      }}
      title={test.name}
    >
      <IconFile size={14} className={`flex-none ${c.sub}`} />
      <span className="min-w-0 flex-1 truncate">
        {test.name}
        {showFolder && test.folderId && (
          <span className={`ml-1.5 text-[11px] ${c.sub}`}>
            · {db.folders.find((f) => f.id === test.folderId)?.name}
          </span>
        )}
      </span>
      <Menu
        trigger={
          <span className={`rounded-md p-1 opacity-0 transition-opacity group-hover:opacity-100 ${c.ghostBtn}`}>
            <IconDots size={15} />
          </span>
        }
        items={testMenuItems(test, t, onTestAction, { hasInProgress: !!db.inProgressSessions?.[test.id] })}
      />
    </div>
  );

  const renderFolderBranch = (folder, depth = 0) => {
    const isOpen = expandedIds.has(folder.id);
    const isSelected = view === 'dashboard' && scope.type === 'folder' && scope.id === folder.id;
    const isTarget = dragOver === folder.id;
    const subFolders = childrenOf(folder.id);
    const directTests = testsDirectlyIn(folder.id);
    const totalCount = countSubtreeTests(db.folders, db.tests, folder.id);
    const color = folder.color || DEFAULT_FOLDER_COLOR;
    const iconColor = getFolderIconColor(folder);

    return (
      <div key={folder.id}>
        <div
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            const data = JSON.stringify({ kind: 'folder', id: folder.id });
            e.dataTransfer.setData('application/x-test-drag', data);
            e.dataTransfer.setData('text/folder-id', folder.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          {...dndHandlers(folder.id, folder.id, folder.name)}
          onClick={() => {
            playClick();
            actions.toggleFolderExpanded(folder.id);
            setScope({ type: 'folder', id: folder.id });
          }}
          style={{
            paddingLeft: `${8 + depth * 14}px`,
            ...(isTarget
              ? {
                  borderColor: color,
                  backgroundColor: hexToRgba(color, 0.16),
                  boxShadow: `0 0 0 1.5px ${hexToRgba(color, 0.55)}`,
                }
              : {}),
          }}
          className={`group flex cursor-pointer items-center gap-1.5 rounded-lg border border-transparent py-1.5 pr-1.5 text-sm font-medium transition-all duration-150 ${
            isTarget ? '' : isSelected ? c.sideActive : c.sideHover
          } ${c.text}`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              playClick();
              actions.toggleFolderExpanded(folder.id);
            }}
            className={`flex h-5 w-5 flex-none items-center justify-center rounded ${c.sub} hover:opacity-100`}
            aria-label={isOpen ? t('collapse') : t('expand')}
          >
            <IconChevron
              size={13}
              className={`transition-transform duration-200 ease-out ${isOpen ? 'rotate-90' : 'rotate-0'}`}
            />
          </button>
          <span style={{ color: iconColor }} className="flex flex-none items-center">
            <FolderIcon icon={folder.icon} open={isOpen} size={16} />
          </span>
          <span className="min-w-0 flex-1 truncate" title={folder.name}>
            {folder.name}
          </span>
          {isTarget ? (
            <span
              style={{ backgroundColor: color, color: '#FFFFFF' }}
              className="flex-none rounded-full px-1.5 py-0.5 text-[9px] font-bold"
            >
              {t('moveHere')}
            </span>
          ) : (
            <span className={`text-xs font-normal ${c.sub}`}>{totalCount}</span>
          )}
          <Menu
            trigger={
              <span className={`rounded-md p-1 opacity-0 transition-opacity group-hover:opacity-100 ${c.ghostBtn}`}>
                <IconDots size={15} />
              </span>
            }
            items={folderMenuItems(folder, t, onFolderAction)}
          />
        </div>

        {/* Smooth CSS Grid height + opacity transition for multi-open animated folder dropdown */}
        <div
          style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
            isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <div className="overflow-hidden">
            <div className="space-y-0.5 pb-1 pt-0.5">
              {subFolders.map((child) => renderFolderBranch(child, depth + 1))}
              <div style={{ paddingLeft: `${12 + depth * 14}px` }} className="space-y-0.5">
                {directTests.map((x) => testRow(x, false))}
                {subFolders.length === 0 && directTests.length === 0 && (
                  <p className={`px-3 py-1.5 text-xs ${c.sub}`}>{t('noTestsInFolder')}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const unfiledOpen = expandedIds.has('__unfiled');
  const activeBgJobs = runningCount + enrichCount;
  const activeWidth = collapsed ? 56 : dragWidth ?? savedWidth;

  return (
    <aside
      style={{ width: `${activeWidth}px` }}
      className={`relative flex flex-none flex-col overflow-hidden border-r ${
        resizing ? '' : 'transition-[width,opacity,transform] duration-250 ease-out'
      } ${c.sidebar} ${c.border}`}
    >
      {collapsed ? (
        <div className="flex h-full w-14 flex-col items-center gap-2 py-3">
          <RailBtn
            title={t('home')}
            active={view === 'dashboard' && scope.type === 'all'}
            onClick={() => {
              playClick();
              setScope({ type: 'all' });
            }}
          >
            <IconHome size={18} />
          </RailBtn>
          <RailBtn
            title={t('starred')}
            active={view === 'starred'}
            onClick={() => {
              playClick();
              onNavigate?.('starred');
            }}
          >
            <IconStar size={18} />
          </RailBtn>
          <RailBtn
            title={t('mistakeBank')}
            active={view === 'mistakes'}
            onClick={() => {
              playClick();
              onNavigate?.('mistakes');
            }}
          >
            <IconAlertCircle size={18} />
          </RailBtn>
          <RailBtn
            title={t('statistics')}
            active={view === 'stats'}
            onClick={() => {
              playClick();
              onNavigate?.('stats');
            }}
          >
            <IconBarChart size={18} />
          </RailBtn>
          <RailBtn
            title={t('coursesNav')}
            active={view === 'courses'}
            onClick={() => {
              playClick();
              onNavigate?.('courses');
            }}
          >
            <IconGraduationCap size={18} />
          </RailBtn>
          <RailBtn
            title={t('importPdf')}
            onClick={() => {
              playClick();
              onImport();
            }}
          >
            <IconUpload size={18} />
          </RailBtn>
          {onOpenPortalBrowser && (
            <RailBtn
              title={t('portalBrowserBtn')}
              onClick={() => {
                playClick();
                onOpenPortalBrowser();
              }}
            >
              <IconGlobe size={18} />
            </RailBtn>
          )}
          <div className="flex-1" />
          {(activeBgJobs > 0 || readyCount > 0) && (
            <RailBtn
              title={
                runningCount > 0
                  ? t('importRunningPill', { n: runningCount })
                  : enrichCount > 0
                    ? t('aiRunningPill', { n: enrichCount })
                    : t('importReadyPill', { n: readyCount })
              }
              onClick={() => {
                playClick();
                onOpenJobs();
              }}
            >
              <span className="relative flex items-center justify-center">
                <IconUpload size={17} className={activeBgJobs > 0 ? c.primaryText : c.correctText} />
                <span
                  className={`absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-[#FFFFFF] ${
                    activeBgJobs > 0 ? c.primaryBg : c.correctBg
                  }`}
                >
                  {activeBgJobs > 0 ? activeBgJobs : readyCount}
                </span>
              </span>
            </RailBtn>
          )}
          {onOpenShortcuts && (
            <RailBtn
              title={`${t('shortcutsTitle')} (?)`}
              onClick={() => {
                playClick();
                onOpenShortcuts();
              }}
            >
              <IconHelpCircle size={18} />
            </RailBtn>
          )}
          <RailBtn
            title={t('settings')}
            active={view === 'settings'}
            onClick={() => {
              playClick();
              onSettings();
            }}
          >
            <IconSettings size={18} />
          </RailBtn>
        </div>
      ) : (
        <div className="flex h-full min-w-[220px] flex-col">
          <div className="space-y-2 px-3 pb-2 pt-3">
            <div className="relative">
              <IconSearch size={15} className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${c.sub}`} />
              <input
                value={search}
                spellCheck={false}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && search.trim()) {
                    e.preventDefault();
                    onOpenGlobalSearch?.(search.trim());
                  }
                }}
                placeholder={t('search')}
                className={`w-full rounded-xl border py-2 pl-9 pr-14 text-sm outline-none ${c.input}`}
              />
              {search ? (
                <button
                  onClick={() => setSearch('')}
                  className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 ${c.ghostBtn}`}
                >
                  <IconX size={13} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onOpenGlobalSearch?.('');
                  }}
                  title="Ctrl+K"
                  className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${c.border} ${c.sub}`}
                >
                  Ctrl+K
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => {
                  playClick();
                  onImport();
                }}
                className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-sm font-medium ${c.primaryBtn}`}
              >
                <IconUpload size={15} className="flex-none" />
                <span className="truncate">{t('importPdf')}</span>
              </button>
              {onOpenPortalBrowser && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onOpenPortalBrowser();
                  }}
                  title={t('portalBrowserBtn')}
                  className={`flex flex-none items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold ${c.outlineBtn}`}
                >
                  <IconGlobe size={15} />
                  <span className="hidden xl:inline">{t('portalBrowserShort')}</span>
                </button>
              )}
            </div>
          </div>

          <nav className="flex-1 overflow-y-auto px-3 pb-3">
            {q && globalRes ? (
              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onOpenGlobalSearch?.(q);
                  }}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${c.selectedBox} ${c.primaryText}`}
                >
                  <IconSearch size={13} /> {t('searchAllResults')}
                </button>

                {globalRes.folders.length === 0 && globalRes.tests.length === 0 && globalRes.questions.length === 0 && (
                  <p className={`px-3 py-4 text-sm ${c.sub}`}>{t('noResults')}</p>
                )}

                {globalRes.folders.length > 0 && (
                  <div className="space-y-0.5">
                    <div className={`px-2 text-[10px] font-semibold uppercase tracking-wider ${c.sub}`}>
                      {t('folders')} ({globalRes.folders.length})
                    </div>
                    {globalRes.folders.slice(0, 5).map((item) => (
                      <button
                        key={item.folder.id}
                        type="button"
                        onClick={() => {
                          playClick();
                          setScope({ type: 'folder', id: item.folder.id });
                        }}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm ${c.sideHover} ${c.text}`}
                      >
                        <span style={{ color: getFolderIconColor(item.folder) }} className="flex flex-none">
                          <FolderIcon icon={item.folder.icon} size={15} />
                        </span>
                        <span className="min-w-0 flex-1 truncate">{item.folder.name}</span>
                      </button>
                    ))}
                  </div>
                )}

                {globalRes.tests.length > 0 && (
                  <div className="space-y-0.5">
                    <div className={`px-2 text-[10px] font-semibold uppercase tracking-wider ${c.sub}`}>
                      {t('testsLabel')} ({globalRes.tests.length})
                    </div>
                    {globalRes.tests.map((item) => testRow(item.test, true))}
                  </div>
                )}

                {globalRes.questions.length > 0 && (
                  <div className="space-y-1">
                    <div className={`px-2 text-[10px] font-semibold uppercase tracking-wider ${c.sub}`}>
                      {t('searchFilterQuestions')} ({globalRes.questions.length})
                    </div>
                    {globalRes.questions.slice(0, 6).map((item) => (
                      <button
                        key={`${item.test.id}-${item.question.id}`}
                        type="button"
                        onClick={() => {
                          playClick();
                          onOpenQuestionInTest?.(item.test, item.questionIndex);
                        }}
                        className={`block w-full rounded-lg border p-2 text-left transition-colors ${c.border} ${c.card} ${c.cardHover}`}
                      >
                        <div className={`truncate text-[10px] font-semibold ${c.primaryText}`}>
                          {item.test.name} · #{item.questionIndex + 1}
                        </div>
                        <div className={`mt-0.5 line-clamp-2 text-xs ${c.text}`}>
                          {item.snippet.before}
                          {item.snippet.match && <b className={c.primaryText}>{item.snippet.match}</b>}
                          {item.snippet.after}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="mt-1 space-y-0.5">
                  <button
                    {...dndHandlers('root', null, t('home'))}
                    onClick={() => {
                      playClick();
                      setScope({ type: 'all' });
                    }}
                    style={
                      dragOver === 'root'
                        ? {
                            borderColor: '#4285F4',
                            backgroundColor: hexToRgba('#4285F4', 0.16),
                            boxShadow: `0 0 0 1.5px ${hexToRgba('#4285F4', 0.5)}`,
                          }
                        : undefined
                    }
                    className={`flex w-full items-center gap-2.5 rounded-lg border border-transparent px-3 py-2 text-sm font-medium transition-all ${
                      dragOver === 'root'
                        ? ''
                        : view === 'dashboard' && scope.type === 'all'
                          ? `${c.sideActive} ${c.primaryText}`
                          : `${c.sideHover} ${c.text}`
                    }`}
                  >
                    <IconHome size={16} /> {t('home')}
                    {dragOver === 'root' ? (
                      <span className="ml-auto rounded-full bg-[#4285F4] px-1.5 py-0.5 text-[9px] font-bold text-[#FFFFFF]">
                        {t('moveHere')}
                      </span>
                    ) : (
                      <span className={`ml-auto text-xs font-normal ${c.sub}`}>{db.tests.length}</span>
                    )}
                  </button>

                  <button
                    onClick={() => {
                      playClick();
                      onNavigate?.('starred');
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      view === 'starred' ? `${c.sideActive} ${c.primaryText}` : `${c.sideHover} ${c.text}`
                    }`}
                  >
                    <IconStar size={16} /> {t('starred')}
                    <span className={`ml-auto text-xs font-normal ${c.sub}`}>{starredCount}</span>
                  </button>

                  <button
                    onClick={() => {
                      playClick();
                      onNavigate?.('mistakes');
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      view === 'mistakes' ? `${c.sideActive} ${c.primaryText}` : `${c.sideHover} ${c.text}`
                    }`}
                  >
                    <IconAlertCircle size={16} /> {t('mistakeBank')}
                    <span className={`ml-auto text-xs font-normal ${c.sub}`}>{mistakeCount}</span>
                  </button>

                  <button
                    onClick={() => {
                      playClick();
                      onNavigate?.('stats');
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      view === 'stats' ? `${c.sideActive} ${c.primaryText}` : `${c.sideHover} ${c.text}`
                    }`}
                  >
                    <IconBarChart size={16} /> {t('statistics')}
                  </button>

                  <button
                    onClick={() => {
                      playClick();
                      onNavigate?.('courses');
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      view === 'courses' ? `${c.sideActive} ${c.primaryText}` : `${c.sideHover} ${c.text}`
                    }`}
                  >
                    <IconGraduationCap size={16} /> {t('coursesNav')}
                    <span className={`ml-auto text-xs font-normal ${c.sub}`}>{(db.courses || []).length}</span>
                  </button>
                </div>

                <div className="mb-1 mt-4 flex items-center justify-between px-3">
                  <span className={`text-[11px] font-semibold uppercase tracking-wider ${c.sub}`}>{t('folders')}</span>
                  <div className="flex items-center gap-0.5">
                    {db.folders.length > 0 && (
                      <button
                        type="button"
                        title={anyExpanded ? t('collapseAllFolders') : t('expandAllFolders')}
                        onClick={handleExpandCollapseAll}
                        className={`rounded-md p-1 ${c.ghostBtn}`}
                      >
                        <IconChevronsUpDown size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      title={t('newFolder')}
                      onClick={() => {
                        playClick();
                        onFolderAction('newFolder', null);
                      }}
                      className={`rounded-md p-1 ${c.ghostBtn}`}
                    >
                      <IconFolderPlus size={16} />
                    </button>
                  </div>
                </div>

                <div className="space-y-0.5">
                  {rootFolders.map((f) => renderFolderBranch(f, 0))}
                </div>

                <div
                  {...dndHandlers('unfiled', null, t('unfiled'))}
                  onClick={() => {
                    playClick();
                    actions.toggleFolderExpanded('__unfiled');
                    setScope({ type: 'unfiled' });
                  }}
                  style={
                    dragOver === 'unfiled'
                      ? {
                          borderColor: '#4285F4',
                          backgroundColor: hexToRgba('#4285F4', 0.16),
                          boxShadow: `0 0 0 1.5px ${hexToRgba('#4285F4', 0.5)}`,
                        }
                      : undefined
                  }
                  className={`mt-1.5 flex cursor-pointer items-center gap-1.5 rounded-lg border border-transparent px-2 py-1.5 text-sm font-medium transition-all ${
                    dragOver === 'unfiled'
                      ? ''
                      : view === 'dashboard' && scope.type === 'unfiled'
                        ? c.sideActive
                        : c.sideHover
                  } ${c.text}`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      playClick();
                      actions.toggleFolderExpanded('__unfiled');
                    }}
                    className={`flex h-5 w-5 flex-none items-center justify-center rounded ${c.sub}`}
                  >
                    <IconChevron
                      size={13}
                      className={`transition-transform duration-200 ease-out ${unfiledOpen ? 'rotate-90' : 'rotate-0'}`}
                    />
                  </button>
                  <IconFolder size={16} className={`flex-none ${c.sub}`} />
                  <span className="min-w-0 flex-1 truncate">{t('unfiled')}</span>
                  {dragOver === 'unfiled' ? (
                    <span className="flex-none rounded-full bg-[#4285F4] px-1.5 py-0.5 text-[9px] font-bold text-[#FFFFFF]">
                      {t('moveHere')}
                    </span>
                  ) : (
                    <span className={`text-xs font-normal ${c.sub}`}>{unfiled.length}</span>
                  )}
                </div>

                <div
                  style={{ gridTemplateRows: unfiledOpen ? '1fr' : '0fr' }}
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    unfiledOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="ml-3 space-y-0.5 pt-0.5">
                      {unfiled.length === 0 && <p className={`px-3 py-1.5 text-xs ${c.sub}`}>{t('noTestsInFolder')}</p>}
                      {unfiled.map((x) => testRow(x, false))}
                    </div>
                  </div>
                </div>
              </>
            )}
          </nav>

          <div className={`space-y-2 border-t p-3 ${c.border}`}>
            {(activeBgJobs > 0 || readyCount > 0) && (
              <button
                onClick={() => {
                  playClick();
                  onOpenJobs();
                }}
                className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                  activeBgJobs > 0 ? `${c.hintBox} ${c.hintText}` : `${c.correctBox} ${c.correctText}`
                }`}
              >
                {activeBgJobs > 0 ? (
                  <span className={`h-3.5 w-3.5 flex-none rounded-full border-2 spin ${c.border} ${c.spinnerTop}`} />
                ) : (
                  <span className={`h-2 w-2 flex-none rounded-full ${c.correctBg}`} />
                )}
                <span className="min-w-0 flex-1 truncate text-left">
                  {runningCount > 0
                    ? t('importRunningPill', { n: runningCount })
                    : enrichCount > 0
                      ? t('aiRunningPill', { n: enrichCount })
                      : t('importReadyPill', { n: readyCount })}
                </span>
              </button>
            )}
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  playClick();
                  onSettings();
                }}
                className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  view === 'settings' ? `${c.sideActive} ${c.primaryText}` : `${c.sideHover} ${c.text}`
                }`}
              >
                <IconSettings size={16} /> {t('settings')}
              </button>
              {onOpenShortcuts && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onOpenShortcuts();
                  }}
                  title={`${t('shortcutsTitle')} (?)`}
                  className={`flex h-9 w-9 flex-none items-center justify-center rounded-lg transition-colors ${c.ghostBtn}`}
                >
                  <IconHelpCircle size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Subtle 4px interactive drag resizer along the right edge (double-click resets to 260px) */}
      {!collapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          title={t('resizeSidebarHint')}
          onMouseDown={startResize}
          onDoubleClick={resetWidth}
          className={`group absolute inset-y-0 right-0 z-20 w-1 cursor-col-resize transition-colors ${
            resizing ? 'bg-[#4285F4]' : 'bg-transparent hover:bg-[#4285F4]'
          }`}
        />
      )}
    </aside>
  );
}

function RailBtn({ children, title, onClick, active }) {
  const { c } = useApp();
  return (
    <button
      title={title}
      onClick={onClick}
      className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
        active ? `${c.sideActive} ${c.primaryText}` : c.ghostBtn
      }`}
    >
      {children}
    </button>
  );
}
