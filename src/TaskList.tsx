import {
  createContext, useContext, useEffect, useMemo, useRef, useState,
  type KeyboardEvent, type PointerEvent, type ReactNode, type SubmitEvent,
} from 'react';
import { flatten, type Task, type TaskNode } from './outline.ts';
import { changeTasks, newId } from './store.ts';
import { EditableText, useNotify } from './ui.tsx';

type Zone = 'before' | 'after' | 'inside';

/** Finished means ticked and every subtask under it is ticked too. Only finished tasks leave the list. */
const finished = (n: TaskNode): boolean => n.done && n.children.every(finished);
interface Actions {
  adding: string | null;
  setAdding: (id: string | null) => void;
  add: (parent: string | null, title: string) => void;
  edit: (id: string, data: Partial<Omit<Task, 'id'>>) => void;
  toggle: (node: TaskNode, done: boolean) => void;
  remove: (node: TaskNode) => void;
  onGrip: (e: PointerEvent, id: string) => void;
  onGripKey: (e: KeyboardEvent, id: string) => void;
}
const ActionsContext = createContext<Actions>(null!);

export function TaskList({ uid, pageId, tree }: { uid: string; pageId: string; tree: TaskNode[] }) {
  // Finished tasks leave the list.
  const visibleTop = tree.filter(n => !finished(n));
  const { say, save } = useNotify();
  const [adding, setAdding] = useState<string | null>(null);
  const root = useRef<HTMLUListElement>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);

  const nodes = useMemo(() => new Map(flatten(tree).map(n => [n.id, n])), [tree]);
  // Drags outlive a render, so they read the newest tree from here.
  const latest = useRef({ tree, nodes });
  useEffect(() => { latest.current = { tree, nodes }; });

  const parentOf = (id: string) => [...latest.current.nodes.values()].find(n => n.children.some(c => c.id === id)) ?? null;
  const siblings = (parent: TaskNode | null) => parent ? parent.children : latest.current.tree;

  /** Put a task at a position under a parent, then renumber that level. */
  const place = (id: string, parent: TaskNode | null, index: number) => {
    const node = latest.current.nodes.get(id);
    if (!node) return;
    const level = siblings(parent).filter(n => n.id !== id);
    level.splice(index, 0, node);
    const parentId = parent?.id ?? null;
    const update = level.flatMap((n, i) =>
      n.id === id ? [{ id, data: { parent: parentId, order: i + 1 } }]
        : n.order !== i + 1 ? [{ id: n.id, data: { order: i + 1 } }] : []);
    save(changeTasks(uid, pageId, { update }));
  };

  const drop = (id: string, target: string, zone: Zone) => {
    const node = latest.current.nodes.get(target);
    if (!node) return;
    if (zone === 'inside') return place(id, node, Infinity);
    const parent = parentOf(target);
    const at = siblings(parent).filter(n => n.id !== id).findIndex(n => n.id === target);
    place(id, parent, at + (zone === 'after' ? 1 : 0));
  };

  // Pointer events, so dragging works the same with a mouse, a pen or a finger.
  const onGrip = (e: PointerEvent, id: string) => {
    if (e.button !== 0 || stopDrag.current) return;
    e.preventDefault();
    const from = root.current!.querySelector<HTMLElement>(`[data-id="${id}"]`)!;
    let over: HTMLElement | null = null, zone: Zone = 'inside', x = e.clientX, y = e.clientY;
    const blocked = new Set([id, ...flatten(latest.current.nodes.get(id)?.children ?? []).map(n => n.id)]);

    const aim = () => {
      over?.removeAttribute('data-drop');
      over = null;
      const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('.row, .endzone') ?? null;
      if (!row || !root.current!.parentElement!.contains(row) || blocked.has(row.dataset.id ?? '')) return;
      const box = row.getBoundingClientRect(), at = (y - box.top) / box.height;
      zone = at < 0.25 ? 'before' : at > 0.75 ? 'after' : 'inside';
      over = row;
      row.dataset.drop = zone;
    };
    const move = (ev: globalThis.PointerEvent) => { x = ev.clientX; y = ev.clientY; aim(); };
    const scroll = setInterval(() => {
      const by = y < 70 ? -12 : y > innerHeight - 70 ? 12 : 0;
      if (by) { scrollBy(0, by); aim(); }
    }, 16);
    const stop = () => {
      clearInterval(scroll);
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', finish);
      removeEventListener('pointercancel', stop);
      removeEventListener('keydown', escape);
      from.classList.remove('dragging');
      document.body.classList.remove('is-dragging');
      over?.removeAttribute('data-drop');
      stopDrag.current = null;
    };
    const finish = () => {
      const target = over;
      stop();
      if (!target) return;
      if (target.dataset.id) drop(id, target.dataset.id, zone);
      else place(id, null, Infinity);
    };
    const escape = (ev: globalThis.KeyboardEvent) => { if (ev.key === 'Escape') stop(); };
    from.classList.add('dragging');
    document.body.classList.add('is-dragging');
    addEventListener('pointermove', move);
    addEventListener('pointerup', finish);
    addEventListener('pointercancel', stop);
    addEventListener('keydown', escape);
    stopDrag.current = stop;
  };

  const onGripKey = (e: KeyboardEvent, id: string) => {
    const parent = parentOf(id), level = siblings(parent), i = level.findIndex(n => n.id === id);
    if (e.key === 'ArrowUp' && i > 0) place(id, parent, i - 1);
    else if (e.key === 'ArrowDown' && i < level.length - 1) place(id, parent, i + 1);
    else if (e.key === 'ArrowRight' && i > 0) place(id, level[i - 1], Infinity);
    else if (e.key === 'ArrowLeft' && parent) {
      const grand = parentOf(parent.id);
      place(id, grand, siblings(grand).findIndex(n => n.id === parent.id) + 1);
    } else return;
    e.preventDefault();
  };

  const actions: Actions = {
    adding, setAdding, onGrip, onGripKey,
    add: (parent, title) => {
      const level = parent ? nodes.get(parent)?.children ?? [] : tree;
      const order = level.reduce((m, n) => Math.max(m, n.order), 0) + 1;
      save(changeTasks(uid, pageId, { set: [{ id: newId(), parent, title, done: false, order }] }));
    },
    edit: (id, data) => save(changeTasks(uid, pageId, { update: [{ id, data }] })),
    toggle: (node, done) => {
      const set = (value: boolean) => save(changeTasks(uid, pageId, { update: [{ id: node.id, data: { done: value } }] }));
      set(done);
      const pending = done ? flatten(node.children).filter(n => !n.done).length : 0;
      if (pending > 0) {
        say(`“${node.title}” ticked, but ${pending} subtask${pending === 1 ? ' is' : 's are'} still pending. `
          + 'It will leave the list once every subtask is ticked. Please complete the subtasks first.', () => set(!done));
        return;
      }
      say(done ? `“${node.title}” ticked.` : `“${node.title}” unticked.`, () => set(!done));
    },
    remove: node => {
      const gone = flatten([node]);
      save(changeTasks(uid, pageId, { remove: gone.map(n => n.id) }));
      say(gone.length === 1 ? 'Task removed.' : `${gone.length} tasks removed.`,
        () => save(changeTasks(uid, pageId, { set: gone })));
    },
  };

  return (
    <ActionsContext value={actions}>
      <div>
        {tree.length > 0 && !visibleTop.length && <p className="empty">Everything here is ticked off.</p>}
        <ul ref={root}>{visibleTop.map(n => <Node key={n.id} node={n} top />)}</ul>
        <div className="endzone" />
      </div>
      <AddForm className="newgoal" placeholder="Add a task" onAdd={t => actions.add(null, t)} mark="+" />
    </ActionsContext>
  );
}

function Node({ node, top = false }: { node: TaskNode; top?: boolean }) {
  const a = useContext(ActionsContext);
  const kids = node.children;
  const visibleKids = kids.filter(k => !finished(k));
  return (
    <li>
      <div className={'row' + (node.done ? ' done' : '') + (top ? ' top' : '')} data-id={node.id}>
        <button type="button" className="handle" title="Drag to reorder or nest"
          aria-label={`Move ${node.title}. Use the arrow keys.`}
          onPointerDown={e => a.onGrip(e, node.id)} onKeyDown={e => a.onGripKey(e, node.id)}>
          <svg viewBox="0 0 10 14" aria-hidden="true">{[2, 7, 12].flatMap(y => [2, 8].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.4" />))}</svg>
        </button>
        <input type="checkbox" className="check" aria-label={`Done: ${node.title}`} checked={node.done}
          onChange={e => a.toggle(node, e.target.checked)} />
        <EditableText className="title" label="Task name" value={node.title} onSave={title => a.edit(node.id, { title })} />
        {kids.length > 0 && <span className="cat-meta">{kids.filter(k => k.done).length}/{kids.length}</span>}
        <div className="actions">
          <button type="button" className="icon" title="Add a subtask" aria-label={`Add a subtask to ${node.title}`}
            onClick={() => a.setAdding(a.adding === node.id ? null : node.id)}>+</button>
          <ConfirmButton className="icon del" label={`Remove ${node.title}`} idle="×" sure="Remove?" onConfirm={() => a.remove(node)} />
        </div>
      </div>
      {a.adding === node.id && (
        <AddForm className="subadd" placeholder="Add a subtask" mark="–" focus
          onAdd={t => a.add(node.id, t)} onCancel={() => a.setAdding(null)} />
      )}
      {visibleKids.length > 0 && <ul className="sub">{visibleKids.map(k => <Node key={k.id} node={k} />)}</ul>}
    </li>
  );
}

function AddForm({ className, placeholder, mark, focus, onAdd, onCancel }: {
  className: string; placeholder: string; mark: string; focus?: boolean; onAdd: (t: string) => void; onCancel?: () => void;
}) {
  const [text, setText] = useState('');
  const submit = (e: SubmitEvent) => {
    e.preventDefault();
    const t = text.replace(/\s+/g, ' ').trim();
    if (!t) return;
    onAdd(t);
    setText('');
  };
  return (
    <form className={className} autoComplete="off" onSubmit={submit}>
      <span className="mark" aria-hidden="true">{mark}</span>
      <input type="text" autoFocus={focus} value={text} placeholder={placeholder} aria-label={placeholder} enterKeyHint="done"
        onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') onCancel?.(); }}
        onBlur={() => { if (!text.trim()) onCancel?.(); }} />
    </form>
  );
}

/** Needs a second click within three seconds. */
export function ConfirmButton({ className, label, idle, sure, onConfirm }: {
  className: string; label: string; idle: ReactNode; sure: string; onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className={className + (armed ? ' armed' : '')} title={label} aria-label={armed ? `${sure} ${label}` : label}
      onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>{armed ? sure : idle}</button>
  );
}
