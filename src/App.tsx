import { onAuthStateChanged, type User } from 'firebase/auth';
import { useEffect, useMemo, useRef, useState } from 'react';
import { auth, configured, leave, signIn } from './firebase.ts';
import { AI_INSTRUCTIONS } from './instructions.ts';
import { buildTree, flatten, toOutline, toTasks, type Outline, type Task } from './outline.ts';
import { PasteDialog, type PasteMode } from './PasteDialog.tsx';
import {
  canUndo, changeTasks, createPages, destroyPage, newId, undo, updatePage, watchPages, watchTasks, type Page, type Snapshot,
} from './store.ts';
import { ConfirmButton, TaskList } from './TaskList.tsx';
import { EditableText, Icon, Logo, NotifyProvider, copyText, message, useNotify } from './ui.tsx';

export function App() {
  return <NotifyProvider>{configured ? <Gate /> : <Setup />}</NotifyProvider>;
}

const Setup = () => (
  <main className="center">
    <h1>Almost <em>ready</em></h1>
    <p>The Firebase settings are missing. Add the six VITE_FIREBASE_ values from the README in Vercel, under Settings, Environment Variables, then redeploy.</p>
  </main>
);

function Gate() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  if (user === undefined) return <main className="center"><p>Loading…</p></main>;
  if (user) return <Workspace key={user.uid} user={user} />;
  const go = () => {
    setError('');
    signIn().catch(e => {
      const code = String(e?.code ?? '');
      if (/popup-closed|cancelled-popup/.test(code)) return;
      setError(code.includes('popup-blocked') ? 'Your browser blocked the Google window. Allow pop-ups for this site and try again.'
        : code.includes('unauthorized-domain') ? `Add ${location.hostname} under Authentication, Settings, Authorized domains in Firebase.`
        : 'Could not sign in: ' + message(e));
    });
  };
  return (
    <main className="center">
      <Brand />
      <h1>All your <em>tasks</em></h1>
      <p>Sign in to see your pages on any device.</p>
      <button type="button" className="btn main" onClick={go}>Continue with Google</button>
      {error && <p className="error" role="alert">{error}</p>}
    </main>
  );
}

const useHash = () => {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return hash;
};
const open = (id: string) => { location.hash = id; };

// On laptops the side list can be hidden. The choice is remembered on this device.
const SIDE_KEY = 'tidy.sideCollapsed';
const readCollapsed = () => { try { return localStorage.getItem(SIDE_KEY) === '1'; } catch { return false; } };
const saveCollapsed = (on: boolean) => { try { localStorage.setItem(SIDE_KEY, on ? '1' : '0'); } catch { /* private mode: keep it for this visit only */ } };

function Workspace({ user }: { user: User }) {
  const uid = user.uid;
  const { say, save } = useNotify();
  const [pages, setPages] = useState<Snapshot<Page>>({ items: [], ready: false, saving: false });
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [renaming, setRenaming] = useState<string | null>(null);
  const toggleSide = (on: boolean) => { setCollapsed(on); saveCollapsed(on); };
  // While hidden, hovering the show button slides the list out; moving away tucks it back in. A click keeps it open.
  const [peek, setPeek] = useState(false);
  const peekTimer = useRef(0);
  const peekOpen = () => { clearTimeout(peekTimer.current); setPeek(true); };
  const peekClose = () => { clearTimeout(peekTimer.current); peekTimer.current = window.setTimeout(() => setPeek(false), 200); };
  useEffect(() => () => clearTimeout(peekTimer.current), []);
  const [pasting, setPasting] = useState(false);
  const hash = useHash();
  useEffect(() => watchPages(uid, setPages, e => setError(message(e))), [uid]);

  const sorted = useMemo(() => [...pages.items].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1)), [pages]);
  const active = sorted.filter(p => !p.deletedAt), deleted = sorted.filter(p => p.deletedAt);
  const page = active.find(p => p.id === hash) ?? active[0] ?? null;
  const nextOrder = sorted.reduce((m, p) => Math.max(m, p.order), 0) + 1;
  useEffect(() => { document.title = page ? `${page.name} · Tidy` : 'Tidy'; }, [page?.name]);

  // Ctrl+Z (Cmd+Z on Mac) undoes the last change to the pages and tasks. Inside a text box it keeps its normal text undo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable]:not([contenteditable="false"])')) return;
      e.preventDefault();
      if (!canUndo()) { say('Nothing to undo.'); return; }
      undo().then(() => say('Undone.'), e2 => say('Could not undo: ' + message(e2)));
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [say]);

  const make = (lists: { name: string; tasks: Task[] }[]) => {
    const made = lists.map((l, i) => ({ ...l, id: newId(), order: nextOrder + i }));
    save(createPages(uid, made));
    open(made[0].id);
    setMenu(false);
  };
  const newPage = () => make([{ name: 'New page', tasks: [] }]);
  const makeFrom = (lists: Outline[]) => make(lists.map(l => ({ name: l.name ?? 'New page', tasks: toTasks(l.items, newId) })));
  const removePage = (p: Page) => {
    save(updatePage(uid, p.id, { deletedAt: Date.now() }));
    say(`“${p.name}” moved to Deleted pages.`, () => { save(updatePage(uid, p.id, { deletedAt: null })); open(p.id); });
  };

  const body = error ? <main className="center"><h1>Could not <em>load</em></h1><p className="error">{error}</p></main>
    : !pages.ready ? <main className="center"><p>Loading your pages…</p></main>
    : page ? <PageView key={page.id} uid={uid} page={page} pagesSaving={pages.saving}
        onNewFrom={makeFrom} onDuplicate={tasks => make([{ name: `${page.name} copy`, tasks }])} onDelete={() => removePage(page)} />
    : (
      <main className="center">
        <h1>Your first <em>page</em></h1>
        <p>Start with a blank page, or let an AI write the list for you: copy the instructions into any AI, tell it your tasks, then paste its answer here.</p>
        <div className="toolbar">
          <CopyInstructions />
          <button type="button" className="btn" onClick={() => setPasting(true)}><Icon name="paste" />Paste AI's answer</button>
          <button type="button" className="btn" onClick={newPage}><Icon name="plus" />Blank page</button>
        </div>
        {pasting && <PasteDialog pageName={null} pageEmpty onClose={() => setPasting(false)} onUse={lists => { setPasting(false); makeFrom(lists); }} />}
      </main>
    );

  return (
    <div className={'shell' + (collapsed ? ' collapsed' : '') + (collapsed && peek ? ' peek' : '')}>
      <button type="button" className="menu-btn" aria-label="Pages" aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="menu" /></button>
      <button type="button" className="expand-btn" aria-label="Show pages" title="Show pages"
        onMouseEnter={peekOpen} onMouseLeave={peekClose} onClick={() => { setPeek(false); toggleSide(false); }}><Icon name="sidebar" /></button>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <nav className={'side' + (menu ? ' open' : '')} aria-label="Pages" onMouseEnter={peekOpen} onMouseLeave={peekClose}>
        <button type="button" className="collapse-btn" aria-label="Hide pages" title="Hide pages" onClick={() => { setPeek(false); toggleSide(true); }}><Icon name="sidebar" /></button>
        <Brand compact />
        <p className="eyebrow">Pages</p>
        <ul>
          {active.map(p => (
            <li key={p.id} className={'page-link' + (p.id === page?.id ? ' on' : '')}>
              {renaming === p.id
                ? <RenameField name={p.name} onSave={name => save(updatePage(uid, p.id, { name }))} onDone={() => setRenaming(null)} />
                : <a href={'#' + p.id} aria-current={p.id === page?.id ? 'page' : undefined} onClick={() => setMenu(false)}>{p.name}</a>}
              <button type="button" className="icon rename" title="Rename page" aria-label={`Rename ${p.name}`} onClick={() => setRenaming(p.id)}><Icon name="pencil" /></button>
              <ConfirmButton className="icon del" label={`Delete page ${p.name}`} idle="×" sure="Delete?" onConfirm={() => removePage(p)} />
            </li>
          ))}
        </ul>
        <button type="button" className="new-page" disabled={!pages.ready} onClick={newPage}><Icon name="plus" />New page</button>
        {deleted.length > 0 && (
          <details>
            <summary>Deleted pages ({deleted.length})</summary>
            <ul>
              {deleted.map(p => (
                <li key={p.id} className="deleted">
                  <span>{p.name}</span>
                  <button type="button" className="link" aria-label={`Restore ${p.name}`} onClick={() => { save(updatePage(uid, p.id, { deletedAt: null })); open(p.id); }}>Restore</button>
                  <ConfirmButton className="link danger" label={`Delete ${p.name} forever`} idle="Delete forever" sure="Are you sure?"
                    onConfirm={() => { say(`Deleting “${p.name}” forever…`); destroyPage(uid, p.id).then(() => say(`“${p.name}” was deleted forever.`), e => say('Could not delete: ' + message(e))); }} />
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="account">
          <span>{user.email}</span>
          <button type="button" className="link" onClick={() => leave().catch(e => say(message(e)))}>Sign out</button>
        </div>
      </nav>
      {body}
    </div>
  );
}

/** The Tidy logo and name. Compact form sits at the top of the side menu. */
function Brand({ compact = false }: { compact?: boolean }) {
  return compact ? (
    <div className="brand"><Logo size={24} /><span>Tidy</span></div>
  ) : (
    <div className="brand-hero"><Logo size={56} /><p className="eyebrow">Tidy</p></div>
  );
}

function CopyInstructions({ iconOnly = false }: { iconOnly?: boolean }) {
  const { say } = useNotify();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2500);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = () => copyText(AI_INSTRUCTIONS).then(() => setCopied(true), e => say(message(e)));
  if (iconOnly) {
    return (
      <button type="button" className="tool main" title="Copy AI instructions" aria-label={copied ? 'Copied' : 'Copy AI instructions'} onClick={copy}>
        <Icon name={copied ? 'check' : 'copy'} />
      </button>
    );
  }
  return (
    <button type="button" className="btn main" onClick={copy}>
      <Icon name={copied ? 'check' : 'copy'} />{copied ? 'Copied' : 'Copy AI instructions'}
    </button>
  );
}

/** Inline rename for a page in the side list. Enter or leaving the box saves; Escape cancels. */
function RenameField({ name, onSave, onDone }: { name: string; onSave: (v: string) => void; onDone: () => void }) {
  const [text, setText] = useState(name);
  const finish = (keep: boolean) => {
    const next = text.replace(/\s+/g, ' ').trim();
    if (keep && next && next !== name) onSave(next);
    onDone();
  };
  return (
    <input className="rename-input" type="text" value={text} aria-label={`Rename ${name}`} autoFocus
      onChange={e => setText(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); }}
      onBlur={() => finish(true)} />
  );
}

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    addEventListener('online', on);
    addEventListener('offline', on);
    return () => { removeEventListener('online', on); removeEventListener('offline', on); };
  }, []);
  return online;
}

function PageView({ uid, page, pagesSaving, onNewFrom, onDuplicate, onDelete }: {
  uid: string; page: Page; pagesSaving: boolean;
  onNewFrom: (lists: Outline[]) => void; onDuplicate: (tasks: Task[]) => void; onDelete: () => void;
}) {
  const { say, save } = useNotify();
  const online = useOnline();
  const [tasks, setTasks] = useState<Snapshot<Task>>({ items: [], ready: false, saving: false });
  const [error, setError] = useState('');
  const [pasting, setPasting] = useState(false);
  const [showDone, setShowDone] = useState(false);
  useEffect(() => watchTasks(uid, page.id, setTasks, e => setError(message(e))), [uid, page.id]);

  const tree = useMemo(() => buildTree(tasks.items), [tasks.items]);
  const total = tasks.items.length, done = tasks.items.filter(t => t.done).length;
  const change = (c: Parameters<typeof changeTasks>[2]) => save(changeTasks(uid, page.id, c));

  const onUse = (lists: Outline[], mode: PasteMode) => {
    setPasting(false);
    if (mode === 'new') return onNewFrom(lists);
    const list = lists[0], before = tasks.items, replace = mode === 'replace';
    const last = replace ? 0 : before.reduce((m, t) => t.parent === null ? Math.max(m, t.order) : m, 0);
    const added = toTasks(list.items, newId, last);
    const rename = list.name && (replace || !total) ? list.name : undefined;
    change({ set: added, remove: replace ? before.map(t => t.id) : [], name: rename });
    say(replace ? 'Page replaced.' : `${added.length} ${added.length === 1 ? 'task' : 'tasks'} added.`, () => change({
      set: replace ? before : [], remove: added.map(t => t.id), name: rename && page.name,
    }));
  };
  const duplicate = () => {
    const ids = new Map(tasks.items.map(t => [t.id, newId()]));
    onDuplicate(tasks.items.map(t => ({ ...t, id: ids.get(t.id)!, parent: t.parent && (ids.get(t.parent) ?? null), done: false })));
  };
  const untick = () => {
    const ticked = tasks.items.filter(t => t.done).map(t => t.id);
    const set = (value: boolean) => change({ update: ticked.map(id => ({ id, data: { done: value } })) });
    set(false);
    say('All tasks unticked.', () => set(true));
  };

  return (
    <main>
      <header>
        <p className="eyebrow">Task list</p>
        <h1>Tasks for <EditableText className="name" label="Page name" value={page.name} onSave={name => save(updatePage(uid, page.id, { name }))} /></h1>
        <div className="progress">
          <div className="bar"><span style={{ width: total ? `${Math.round(done / total * 100)}%` : 0 }} /></div>
          <div className="count">{total ? `${done} of ${total} done` : 'Nothing yet'}</div>
        </div>
        <p className="status">{!online ? 'Offline. Changes are kept on this device and sync when you reconnect.' : !tasks.ready ? 'Loading…' : tasks.saving || pagesSaving ? 'Saving…' : 'Saved'}</p>
        <div className="toolbar tools">
          <CopyInstructions iconOnly />
          <button type="button" className="tool" title="Paste AI's answer" aria-label="Paste AI's answer" disabled={!tasks.ready} onClick={() => setPasting(true)}><Icon name="paste" /></button>
          <button type="button" className="tool" title="Copy this list" aria-label="Copy this list" disabled={!total}
            onClick={() => copyText(toOutline(page.name, tree)).then(() => say(`Copied ${flatten(tree).length} tasks as text.`), e => say(message(e)))}><Icon name="list" /></button>
          <button type="button" className="tool" title="Duplicate page" aria-label="Duplicate page" disabled={!tasks.ready} onClick={duplicate}><Icon name="layers" /></button>
          <button type="button" className="tool" title={showDone ? 'Hide completed' : `Show completed (${done})`} aria-label={showDone ? 'Hide completed' : 'Show completed'}
            aria-pressed={showDone} disabled={!done} onClick={() => setShowDone(!showDone)}><Icon name={showDone ? 'eyeOff' : 'eye'} /></button>
          <button type="button" className="tool" title="Untick all" aria-label="Untick all" disabled={!done} onClick={untick}><Icon name="undo" /></button>
          <ConfirmButton className="tool danger" label="Delete this page" idle={<Icon name="trash" />} sure="Delete?" onConfirm={onDelete} />
        </div>
      </header>
      {error ? <p className="error" role="alert">{error}</p> : tasks.ready && (
        <>
          {!total && <p className="empty">Begin with one task below.</p>}
          <TaskList uid={uid} pageId={page.id} tree={tree} showDone={showDone} />
        </>
      )}
      {pasting && <PasteDialog pageName={page.name} pageEmpty={!total} onClose={() => setPasting(false)} onUse={onUse} />}
    </main>
  );
}
