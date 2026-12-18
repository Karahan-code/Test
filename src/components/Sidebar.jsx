import { useMemo, useState } from 'react';
import { useApp } from '../i18n';
import { Menu, PromptModal, ConfirmModal } from './ui';
import {
  IconChevron,
  IconDots,
  IconFile,
  IconFolder,
  IconFolderOpen,
  IconFolderPlus,
  IconHome,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSettings,
  IconTrash,
  IconUpload,
  IconX,
} from './Icons';
import { testMenuItems } from './testMenu';

export function Sidebar({ scope, setScope, search, setSearch, onImport, onSettings, onTestAction, view }) {
  const { db, c, t, actions, settings } = useApp();
  const collapsed = settings.sidebarCollapsed;
  const [openFolder, setOpenFolder] = useState(null); // accordion: only one id at a time
  const [dragOver, setDragOver] = useState(null);
  const [modal, setModal] = useState(null);

  const q = search.trim().toLowerCase();
  const results = useMemo(
    () => (q ? db.tests.filter((x) => x.name.toLowerCase().includes(q)) : []),
    [db.tests, q]
  );
  const testsIn = (folderId) => db.tests.filter((x) => (x.folderId || null) === folderId);
  const unfiled = testsIn(null);

  const onDrop = (e, folderId) => {
    e.preventDefault();
    setDragOver(null);
    const id = e.dataTransfer.getData('text/test-id');
    if (id) actions.moveTest(id, folderId);
  };
  const dnd = (key, folderId) => ({
    onDragOver: (e) => {
      if (e.dataTransfer.types.includes('text/test-id')) {
        e.preventDefault();
        setDragOver(key);
      }
    },
    onDragLeave: () => setDragOver((d) => (d === key ? null : d)),
    onDrop: (e) => onDrop(e, folderId),
  });

  const toggleFolder = (id) => {
    // accordion: opening one automatically closes all others
    setOpenFolder((cur) => (cur === id ? null : id));
    setScope({ type: 'folder', id });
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
      onClick={() => onTestAction('start', test)}
      onDoubleClick={() => onTestAction('start', test)}
      title={test.name}
    >
      <IconFile size={15} className={c.sub} />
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
            <IconDots size={16} />
          </span>
        }
        items={testMenuItems(test, t, onTestAction)}
      />
    </div>
  );

  if (collapsed) {
    return (
      <aside className={`flex w-14 flex-none flex-col items-center gap-2 border-r py-3 ${c.sidebar} ${c.border}`}>
        <RailBtn title={t('allTests')} active={view === 'dashboard'} onClick={() => setScope({ type: 'all' })}>
          <IconHome size={18} />
        </RailBtn>
        <RailBtn title={t('importPdf')} onClick={onImport}>
          <IconUpload size={18} />
        </RailBtn>
        <div className="flex-1" />
        <RailBtn title={t('settings')} active={view === 'settings'} onClick={onSettings}>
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
            placeholder={t('search')}
            className={`w-full rounded-xl border py-2 pl-9 pr-8 text-sm outline-none ${c.input}`}
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 ${c.ghostBtn}`}
            >
              <IconX size={13} />
            </button>
          )}
        </div>
        <button
          onClick={onImport}
          className={`flex w-full items-center justify-center gap-2 rounded-xl py-2 text-sm font-medium ${c.primaryBtn}`}
        >
          <IconUpload size={16} /> {t('importPdf')}
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-3">
        {q ? (
          <div className="space-y-0.5 pt-1">
            {results.length === 0 && <p className={`px-3 py-4 text-sm ${c.sub}`}>{t('noResults')}</p>}
            {results.map((x) => testRow(x, true))}
          </div>
        ) : (
          <>
            <button
              onClick={() => setScope({ type: 'all' })}
              className={`mt-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
                view === 'dashboard' && scope.type === 'all' ? `${c.sideActive} ${c.primaryText}` : `${c.sideHover} ${c.text}`
              }`}
            >
              <IconHome size={16} /> {t('allTests')}
              <span className={`ml-auto text-xs font-normal ${c.sub}`}>{db.tests.length}</span>
            </button>

            <div className="mb-1 mt-4 flex items-center justify-between px-3">
              <span className={`text-[11px] font-semibold uppercase tracking-wider ${c.sub}`}>{t('folders')}</span>
              <button
                title={t('newFolder')}
                onClick={() => setModal({ type: 'newFolder' })}
                className={`rounded-md p-1 ${c.ghostBtn}`}
              >
                <IconFolderPlus size={16} />
              </button>
            </div>

            {db.folders.map((f) => {
              const isOpen = openFolder === f.id;
              const list = testsIn(f.id);
              return (
                <div key={f.id}>
                  <div
                    {...dnd(f.id, f.id)}
                    onClick={() => toggleFolder(f.id)}
                    className={`group flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium ${
                      dragOver === f.id
                        ? `${c.sideActive} ring-1 ${c.primaryRing}`
                        : view === 'dashboard' && scope.type === 'folder' && scope.id === f.id
                          ? c.sideActive
                          : c.sideHover
                    } ${c.text}`}
                  >
                    <IconChevron size={14} className={`${c.sub} transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                    {isOpen ? <IconFolderOpen size={16} className={c.primaryText} /> : <IconFolder size={16} className={c.sub} />}
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    <span className={`text-xs font-normal ${c.sub}`}>{list.length}</span>
                    <Menu
                      trigger={
                        <span className={`rounded-md p-1 opacity-0 group-hover:opacity-100 ${c.ghostBtn}`}>
                          <IconDots size={16} />
                        </span>
                      }
                      items={[
                        { label: t('renameFolder'), icon: <IconPencil size={15} />, onClick: () => setModal({ type: 'renameFolder', folder: f }) },
                        { divider: true },
                        { label: t('deleteFolder'), icon: <IconTrash size={15} />, danger: true, onClick: () => setModal({ type: 'deleteFolder', folder: f }) },
                      ]}
                    />
                  </div>
                  {isOpen && (
                    <div className="ml-3 space-y-0.5 border-l pl-1 pt-0.5 pb-1" style={{ borderColor: 'transparent' }}>
                      {list.length === 0 && <p className={`px-3 py-2 text-xs ${c.sub}`}>{t('noTestsInFolder')}</p>}
                      {list.map((x) => testRow(x))}
                    </div>
                  )}
                </div>
              );
            })}

            <div
              {...dnd('unfiled', null)}
              onClick={() => {
                setOpenFolder((cur) => (cur === 'unfiled' ? null : 'unfiled'));
                setScope({ type: 'unfiled' });
              }}
              className={`mt-1 flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium ${
                dragOver === 'unfiled'
                  ? `${c.sideActive} ring-1 ${c.primaryRing}`
                  : view === 'dashboard' && scope.type === 'unfiled'
                    ? c.sideActive
                    : c.sideHover
              } ${c.text}`}
            >
              <IconChevron size={14} className={`${c.sub} transition-transform ${openFolder === 'unfiled' ? 'rotate-90' : ''}`} />
              <IconFolder size={16} className={c.sub} />
              <span className="min-w-0 flex-1 truncate">{t('unfiled')}</span>
              <span className={`text-xs font-normal ${c.sub}`}>{unfiled.length}</span>
            </div>
            {openFolder === 'unfiled' && (
              <div className="ml-3 space-y-0.5 pt-0.5">
                {unfiled.length === 0 && <p className={`px-3 py-2 text-xs ${c.sub}`}>{t('noTestsInFolder')}</p>}
                {unfiled.map((x) => testRow(x))}
              </div>
            )}
          </>
        )}
      </nav>

      <div className={`border-t p-3 ${c.border}`}>
        <button
          onClick={onSettings}
          className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${
            view === 'settings' ? `${c.sideActive} ${c.primaryText}` : `${c.sideHover} ${c.text}`
          }`}
        >
          <IconSettings size={16} /> {t('settings')}
        </button>
      </div>

      {modal?.type === 'newFolder' && (
        <PromptModal
          title={t('newFolder')}
          label={t('folderName')}
          confirmLabel={t('create')}
          onClose={() => setModal(null)}
          onSubmit={(name) => {
            const id = actions.addFolder(name);
            setOpenFolder(id);
            setScope({ type: 'folder', id });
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
      {modal?.type === 'deleteFolder' && (
        <ConfirmModal
          title={t('deleteFolder')}
          message={t('deleteFolderMsg', { name: modal.folder.name })}
          confirmLabel={t('delete')}
          onClose={() => setModal(null)}
          onConfirm={() => {
            actions.deleteFolder(modal.folder.id);
            if (openFolder === modal.folder.id) setOpenFolder(null);
            if (scope.type === 'folder' && scope.id === modal.folder.id) setScope({ type: 'all' });
          }}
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
      className={`flex h-9 w-9 items-center justify-center rounded-lg ${active ? `${c.sideActive} ${c.primaryText}` : c.ghostBtn}`}
    >
      {children}
    </button>
  );
}
