import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../i18n';
import { useImportQueue } from '../importQueue';
import { Menu } from './ui';
import {
  IconAlertCircle,
  IconBarChart,
  IconChevron,
  IconDots,
  IconFile,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconHome,
  IconSearch,
  IconSettings,
  IconStar,
  IconUpload,
  IconX,
} from './Icons';
import { testMenuItems } from './testMenu';
import { folderMenuItems } from './folderMenu';
import { playClick } from '../sound';
import { runGlobalSearch } from '../search';
import { canMoveFolder, countSubtreeTests, DEFAULT_FOLDER_COLOR, getFolderAncestors } from '../utils';

export function Sidebar({
  scope,
  setScope,
  search,
  setSearch,
  onOpenGlobalSearch,
  onOpenQuestionInTest,
  onImport,
  onSettings,
  onNavigate,
  onTestAction,
  onFolderAction,
  onOpenJobs,
  view,
}) {
  const { db, c, t, actions, settings } = useApp();
  const { runningCount, readyCount, enrichCount } = useImportQueue();
  const collapsed = settings.sidebarCollapsed;

  // Single-open sibling accordion per parent level: { [parentKey]: openId | null }
  const [openByParent, setOpenByParent] = useState({});
  const [dragOver, setDragOver] = useState(null);

  // Sync accordion path whenever user navigates into a folder from Dashboard / Breadcrumb
  useEffect(() => {
    if (view === 'dashboard' && scope.type === 'folder' && scope.id) {
      const chain = getFolderAncestors(db.folders, scope.id);
      if (chain.length) {
        setOpenByParent((prev) => {
          const next = { ...prev };
          for (const f of chain) {
            next[f.parentId || 'root'] = f.id;
          }
          return next;
        });
      }
    }
  }, [view, scope.type, scope.id]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const onDropOnFolder = (e, targetFolderId) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(null);
    const testId = e.dataTransfer.getData('text/test-id');
    if (testId) {
      actions.moveTest(testId, targetFolderId);
      return;
    }
    const folderId = e.dataTransfer.getData('text/folder-id');
    if (folderId && canMoveFolder(db.folders, folderId, targetFolderId)) {
      actions.moveFolder(folderId, targetFolderId);
    }
  };

  const dndHandlers = (key, targetFolderId) => ({
    onDragOver: (e) => {
      const types = e.dataTransfer.types;
      if (types.includes('text/test-id') || types.includes('text/folder-id')) {
        e.preventDefault();
        setDragOver(key);
      }
    },
    onDragLeave: () => setDragOver((d) => (d === key ? null : d)),
    onDrop: (e) => onDropOnFolder(e, targetFolderId),
  });

  const toggleFolder = (folder) => {
    playClick();
    const pKey = folder.parentId || 'root';
    // Expanding a folder automatically collapses any open sibling at the same parent level
    setOpenByParent((prev) => ({
      ...prev,
      [pKey]: prev[pKey] === folder.id ? null : folder.id,
    }));
    setScope({ type: 'folder', id: folder.id });
  };

  const toggleUnfiled = () => {
    playClick();
    setOpenByParent((prev) => ({
      ...prev,
      root: prev.root === 'unfiled' ? null : 'unfiled',
    }));
    setScope({ type: 'unfiled' });
  };

  const testRow = (test, showFolder) => (
    <div
      key={test.id}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/test-id', test.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className={`group flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pl-3 pr-1.5 text-sm ${c.sideHover} ${c.text}`}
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
          <span className={`rounded-md p-1 opacity-0 group-hover:opacity-100 ${c.ghostBtn}`}>
            <IconDots size={15} />
          </span>
        }
        items={testMenuItems(test, t, onTestAction)}
      />
    </div>
  );

  const renderFolderBranch = (folder, depth = 0) => {
    const pKey = folder.parentId || 'root';
    const isOpen = openByParent[pKey] === folder.id;
    const isSelected = view === 'dashboard' && scope.type === 'folder' && scope.id === folder.id;
    const subFolders = childrenOf(folder.id);
    const directTests = testsDirectlyIn(folder.id);
    const totalCount = countSubtreeTests(db.folders, db.tests, folder.id);
    const color = folder.color || DEFAULT_FOLDER_COLOR;

    return (
      <div key={folder.id}>
        <div
          draggable
          onDragStart={(e) => {
            e.stopPropagation();
            e.dataTransfer.setData('text/folder-id', folder.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
          {...dndHandlers(folder.id, folder.id)}
          onClick={() => toggleFolder(folder)}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={`group flex cursor-pointer items-center gap-1.5 rounded-lg py-1.5 pr-1.5 text-sm font-medium ${
            dragOver === folder.id
              ? `${c.sideActive} ring-1 ${c.primaryRing}`
              : isSelected
                ? c.sideActive
                : c.sideHover
          } ${c.text}`}
        >
          <IconChevron size={13} className={`flex-none ${c.sub} transition-transform ${isOpen ? 'rotate-90' : ''}`} />
          <span style={{ color }} className="flex flex-none items-center">
            {isOpen ? <IconFolderOpen size={16} /> : <IconFolder size={16} />}
          </span>
          <span className="min-w-0 flex-1 truncate" title={folder.name}>
            {folder.name}
          </span>
          <span className={`text-xs font-normal ${c.sub}`}>{totalCount}</span>
          <Menu
            trigger={
              <span className={`rounded-md p-1 opacity-0 group-hover:opacity-100 ${c.ghostBtn}`}>
                <IconDots size={15} />
              </span>
            }
            items={folderMenuItems(folder, t, onFolderAction)}
          />
        </div>

        {isOpen && (
          <div className="space-y-0.5 pb-1 pt-0.5">
            {subFolders.map((child) => renderFolderBranch(child, depth + 1))}
            <div style={{ paddingLeft: `${12 + depth * 14}px` }} className="space-y-0.5">
              {directTests.map((x) => testRow(x, false))}
              {subFolders.length === 0 && directTests.length === 0 && (
                <p className={`px-3 py-1.5 text-xs ${c.sub}`}>{t('noTestsInFolder')}</p>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const activeBgJobs = runningCount + enrichCount;

  if (collapsed) {
    return (
      <aside className={`flex w-14 flex-none flex-col items-center gap-2 border-r py-3 ${c.sidebar} ${c.border}`}>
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
          title={t('importPdf')}
          onClick={() => {
            playClick();
            onImport();
          }}
        >
          <IconUpload size={18} />
        </RailBtn>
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
      </aside>
    );
  }

  return (
    <aside className={`flex w-72 flex-none flex-col border-r ${c.sidebar} ${c.border}`}>
      <div className="space-y-2 px-3 pb-2 pt-3">
        <div className="relative">
          <IconSearch size={15} className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${c.sub}`} />
          <input
            value={search}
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
        <button
          onClick={() => {
            playClick();
            onImport();
          }}
          className={`flex w-full items-center justify-center gap-2 rounded-xl py-2 text-sm font-medium ${c.primaryBtn}`}
        >
          <IconUpload size={16} /> {t('importPdf')}
        </button>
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
                    <span style={{ color: item.color }} className="flex flex-none">
                      <IconFolder size={15} />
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
                {...dndHandlers('root', null)}
                onClick={() => {
                  playClick();
                  setScope({ type: 'all' });
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
                  dragOver === 'root'
                    ? `${c.sideActive} ring-1 ${c.primaryRing}`
                    : view === 'dashboard' && scope.type === 'all'
                      ? `${c.sideActive} ${c.primaryText}`
                      : `${c.sideHover} ${c.text}`
                }`}
              >
                <IconHome size={16} /> {t('home')}
                <span className={`ml-auto text-xs font-normal ${c.sub}`}>{db.tests.length}</span>
              </button>

              <button
                onClick={() => {
                  playClick();
                  onNavigate?.('starred');
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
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
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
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
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
                  view === 'stats' ? `${c.sideActive} ${c.primaryText}` : `${c.sideHover} ${c.text}`
                }`}
              >
                <IconBarChart size={16} /> {t('statistics')}
              </button>
            </div>

            <div className="mb-1 mt-4 flex items-center justify-between px-3">
              <span className={`text-[11px] font-semibold uppercase tracking-wider ${c.sub}`}>{t('folders')}</span>
              <button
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

            <div className="space-y-0.5">
              {rootFolders.map((f) => renderFolderBranch(f, 0))}
            </div>

            <div
              {...dndHandlers('unfiled', null)}
              onClick={toggleUnfiled}
              className={`mt-1.5 flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium ${
                dragOver === 'unfiled'
                  ? `${c.sideActive} ring-1 ${c.primaryRing}`
                  : view === 'dashboard' && scope.type === 'unfiled'
                    ? c.sideActive
                    : c.sideHover
              } ${c.text}`}
            >
              <IconChevron size={13} className={`flex-none ${c.sub} transition-transform ${openByParent.root === 'unfiled' ? 'rotate-90' : ''}`} />
              <IconFolder size={16} className={`flex-none ${c.sub}`} />
              <span className="min-w-0 flex-1 truncate">{t('unfiled')}</span>
              <span className={`text-xs font-normal ${c.sub}`}>{unfiled.length}</span>
            </div>
            {openByParent.root === 'unfiled' && (
              <div className="ml-3 space-y-0.5 pt-0.5">
                {unfiled.length === 0 && <p className={`px-3 py-1.5 text-xs ${c.sub}`}>{t('noTestsInFolder')}</p>}
                {unfiled.map((x) => testRow(x, false))}
              </div>
            )}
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
        <button
          onClick={() => {
            playClick();
            onSettings();
          }}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
            view === 'settings' ? `${c.sideActive} ${c.primaryText}` : `${c.sideHover} ${c.text}`
          }`}
        >
          <IconSettings size={16} /> {t('settings')}
        </button>
      </div>
    </aside>
  );
}

function RailBtn({ children, title, onClick, active }) {
  const { c } = useApp();
  return (
    <button
      title={title}
      onClick={onClick}
      className={`flex h-9 w-9 items-center justify-center rounded-lg ${active ? `${c.sideActive} ${c.primaryText}` : c.ghostBtn}`}
    >
      {children}
    </button>
  );
}
