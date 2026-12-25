// Everything that touches Firestore.
//   users/{uid}/pages/{pageId}                { name, order, deletedAt }
//   users/{uid}/pages/{pageId}/tasks/{taskId} { parent, title, done, order }
import {
  collection, doc, getDocsFromServer, onSnapshot, writeBatch,
  type DocumentData, type DocumentReference,
} from 'firebase/firestore';
import { db } from './firebase.ts';
import type { Task } from './outline.ts';
import { titleCase } from './text.ts';

export interface Page { id: string; name: string; order: number; deletedAt: number | null }
export interface Snapshot<T> { items: T[]; ready: boolean; saving: boolean }

type Op =
  | { set: DocumentReference; data: DocumentData }
  | { update: DocumentReference; data: DocumentData }
  | { remove: DocumentReference };

export const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 20);

const pagesCol = (uid: string) => collection(db, 'users', uid, 'pages');
const pageRef = (uid: string, id: string) => doc(pagesCol(uid), id);
const tasksCol = (uid: string, page: string) => collection(pageRef(uid, page), 'tasks');

// A copy of every page and task loaded on this device, keyed by document path.
// It lets each write remember how to put the old version back, so Ctrl+Z can undo it.
const cache = new Map<string, DocumentData>();
const history: Op[][] = [];
const HISTORY_LIMIT = 200;

const refOf = (op: Op) => ('set' in op ? op.set : 'update' in op ? op.update : op.remove);

/** The operations that would restore what these changes are about to overwrite. */
function undoFor(ops: Op[]): Op[] {
  const undo: Op[] = [], seen = new Set<string>();
  for (const op of ops) {
    const ref = refOf(op);
    if (seen.has(ref.path)) continue;
    seen.add(ref.path);
    const before = cache.get(ref.path);
    undo.push(before ? { set: ref, data: before } : { remove: ref });
  }
  return undo;
}

function applyToCache(ops: Op[]) {
  for (const op of ops) {
    const path = refOf(op).path;
    if ('set' in op) cache.set(path, { ...op.data });
    else if ('update' in op) cache.set(path, { ...(cache.get(path) ?? {}), ...op.data });
    else cache.delete(path);
  }
}

/** Applied on this device at once; the promise settles when the server has it. */
async function commit(ops: Op[], record = true) {
  if (record && ops.length) {
    history.push(undoFor(ops));
    if (history.length > HISTORY_LIMIT) history.shift();
  }
  applyToCache(ops);
  const sends: Promise<void>[] = [];
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + 400)) {
      if ('set' in op) batch.set(op.set, op.data);
      else if ('update' in op) batch.update(op.update, op.data);
      else batch.delete(op.remove);
    }
    sends.push(batch.commit());
  }
  await Promise.all(sends);
}

/** Bring the copy of one collection up to date with what the server says it holds. */
function syncCache(colPath: string, docs: { ref: DocumentReference; data: () => DocumentData }[]) {
  const prefix = colPath + '/';
  for (const key of [...cache.keys()]) {
    if (key.startsWith(prefix) && !key.slice(prefix.length).includes('/')) cache.delete(key);
  }
  for (const d of docs) cache.set(d.ref.path, d.data());
}

/** Existing text is shown in the house casing too, so older titles and names match new ones. */
const casedText = <T extends object>(item: T): T => ({
  ...item,
  ...('title' in item && typeof item.title === 'string' ? { title: titleCase(item.title) } : {}),
  ...('name' in item && typeof item.name === 'string' ? { name: titleCase(item.name) } : {}),
});

function watch<T>(col: ReturnType<typeof collection>, next: (s: Snapshot<T>) => void, fail: (e: Error) => void) {
  return onSnapshot(col, { includeMetadataChanges: true }, snap => {
    // An empty answer from the device cache only means nothing has loaded yet, so it does not replace the copy.
    if (!snap.metadata.fromCache || !snap.empty) syncCache(col.path, snap.docs);
    next({
      items: snap.docs.map(d => casedText({ id: d.id, ...d.data() }) as T),
      ready: !snap.metadata.fromCache || !snap.empty || !navigator.onLine,
      saving: snap.metadata.hasPendingWrites,
    });
  }, fail);
}

/** Undo the most recent change. Returns false when there is nothing left to undo. */
export async function undo(): Promise<boolean> {
  const ops = history.pop();
  if (!ops) return false;
  await commit(ops, false);
  return true;
}
export const canUndo = () => history.length > 0;

export const watchPages = (uid: string, next: (s: Snapshot<Page>) => void, fail: (e: Error) => void) =>
  watch<Page>(pagesCol(uid), next, fail);
export const watchTasks = (uid: string, page: string, next: (s: Snapshot<Task>) => void, fail: (e: Error) => void) =>
  watch<Task>(tasksCol(uid, page), next, fail);

const taskData = ({ parent, title, done, order }: Task) => ({ parent, title: titleCase(title), done, order });

export function createPages(uid: string, pages: { id: string; name: string; order: number; tasks: Task[] }[]) {
  return commit(pages.flatMap(p => [
    { set: pageRef(uid, p.id), data: { name: titleCase(p.name), order: p.order, deletedAt: null } },
    ...p.tasks.map(t => ({ set: doc(tasksCol(uid, p.id), t.id), data: taskData(t) })),
  ]));
}

/** Puts pages in a new order as one change, so a single Ctrl+Z undoes the whole move. */
export const reorderPages = (uid: string, updates: { id: string; order: number }[]) =>
  commit(updates.map(u => ({ update: pageRef(uid, u.id), data: { order: u.order } })));

export const updatePage = (uid: string, id: string, data: Partial<Omit<Page, 'id'>>) =>
  commit([{ update: pageRef(uid, id), data: data.name === undefined ? data : { ...data, name: titleCase(data.name) } }]);

/** Permanent. Reads from the server so no task is left behind. */
export async function destroyPage(uid: string, id: string) {
  const snap = await getDocsFromServer(tasksCol(uid, id));
  // Not recorded: deleting forever cannot be undone.
  await commit([...snap.docs.map(d => ({ remove: d.ref })), { remove: pageRef(uid, id) }], false);
}

export function changeTasks(uid: string, page: string, change: {
  set?: Task[]; update?: { id: string; data: Partial<Omit<Task, 'id'>> }[]; remove?: string[]; name?: string;
}) {
  const at = (id: string) => doc(tasksCol(uid, page), id);
  return commit([
    ...(change.name === undefined ? [] : [{ update: pageRef(uid, page), data: { name: titleCase(change.name) } }]),
    ...(change.set ?? []).map(t => ({ set: at(t.id), data: taskData(t) })),
    ...(change.update ?? []).map(u => ({ update: at(u.id), data: u.data.title === undefined ? u.data : { ...u.data, title: titleCase(u.data.title) } })),
    ...(change.remove ?? []).map(id => ({ remove: at(id) })),
  ]);
}
