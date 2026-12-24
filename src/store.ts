// Everything that touches Firestore.
//   users/{uid}/pages/{pageId}                { name, order, deletedAt }
//   users/{uid}/pages/{pageId}/tasks/{taskId} { parent, title, done, order }
import {
  collection, doc, getDocsFromServer, onSnapshot, writeBatch,
  type DocumentData, type DocumentReference,
} from 'firebase/firestore';
import { db } from './firebase.ts';
import type { Task } from './outline.ts';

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

/** Applied on this device at once; the promise settles when the server has it. */
async function commit(ops: Op[]) {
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

function watch<T>(col: ReturnType<typeof collection>, next: (s: Snapshot<T>) => void, fail: (e: Error) => void) {
  return onSnapshot(col, { includeMetadataChanges: true }, snap => next({
    items: snap.docs.map(d => ({ id: d.id, ...d.data() }) as T),
    // An empty answer from the device cache only means nothing has loaded yet.
    ready: !snap.metadata.fromCache || !snap.empty || !navigator.onLine,
    saving: snap.metadata.hasPendingWrites,
  }), fail);
}

export const watchPages = (uid: string, next: (s: Snapshot<Page>) => void, fail: (e: Error) => void) =>
  watch<Page>(pagesCol(uid), next, fail);
export const watchTasks = (uid: string, page: string, next: (s: Snapshot<Task>) => void, fail: (e: Error) => void) =>
  watch<Task>(tasksCol(uid, page), next, fail);

const taskData = ({ parent, title, done, order }: Task) => ({ parent, title, done, order });

export function createPages(uid: string, pages: { id: string; name: string; order: number; tasks: Task[] }[]) {
  return commit(pages.flatMap(p => [
    { set: pageRef(uid, p.id), data: { name: p.name, order: p.order, deletedAt: null } },
    ...p.tasks.map(t => ({ set: doc(tasksCol(uid, p.id), t.id), data: taskData(t) })),
  ]));
}

export const updatePage = (uid: string, id: string, data: Partial<Omit<Page, 'id'>>) =>
  commit([{ update: pageRef(uid, id), data }]);

/** Permanent. Reads from the server so no task is left behind. */
export async function destroyPage(uid: string, id: string) {
  const snap = await getDocsFromServer(tasksCol(uid, id));
  await commit([...snap.docs.map(d => ({ remove: d.ref })), { remove: pageRef(uid, id) }]);
}

export function changeTasks(uid: string, page: string, change: {
  set?: Task[]; update?: { id: string; data: Partial<Omit<Task, 'id'>> }[]; remove?: string[]; name?: string;
}) {
  const at = (id: string) => doc(tasksCol(uid, page), id);
  return commit([
    ...(change.name === undefined ? [] : [{ update: pageRef(uid, page), data: { name: change.name } }]),
    ...(change.set ?? []).map(t => ({ set: at(t.id), data: taskData(t) })),
    ...(change.update ?? []).map(u => ({ update: at(u.id), data: u.data })),
    ...(change.remove ?? []).map(id => ({ remove: at(id) })),
  ]);
}
