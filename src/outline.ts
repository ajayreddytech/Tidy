// The plain-text format shared with the AI, and the tree helpers around it.

export interface Task {
  id: string;
  parent: string | null;
  title: string;
  done: boolean;
  order: number;
}
export interface TaskNode extends Task { children: TaskNode[] }
export interface OutlineItem { title: string; done: boolean; depth: number }
export interface Outline { name: string | null; items: OutlineItem[] }

const LIST = /^\s*(?:#+\s*)?\**\s*LIST\s*\**\s*:\s*(.+)$/i;
const BULLET = /^(\s*)(?:[-*+•◦▪‣–—]|\d{1,3}[.)])\s+(.*)$/;
const HEADING = /^\s*(#{1,6})\s+(.*)$/;
const BOX = /^(?:\[([ xX]?)\]|([☐☑✅]))\s*/;

const clean = (s: string) => s.replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim();
const hasMarker = (l: string) => BULLET.test(l) || HEADING.test(l) || BOX.test(l.trim());

/** Keep only what is inside ``` blocks, when those blocks hold the list. */
function unfence(lines: string[]) {
  const inside: string[] = [], all: string[] = [];
  let open = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) { open = !open; continue; }
    all.push(line);
    if (open) inside.push(line);
  }
  return inside.some(hasMarker) ? inside : all;
}

export function parseOutline(text: string): { lists: Outline[]; skipped: string[] } {
  const lines = unfence(text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\u00a0/g, ' ').split('\n'));
  const marked = lines.some(l => !LIST.test(l) && hasMarker(l));
  const lists: Outline[] = [];
  const skipped: string[] = [];
  let current: Outline | null = null;
  let stack: number[] = [];

  for (const line of lines) {
    if (!line.trim()) continue;
    const list = line.match(LIST);
    if (list) {
      current = { name: clean(list[1]) || null, items: [] };
      lists.push(current);
      stack = [];
      continue;
    }
    let indent = line.length - line.trimStart().length;
    let body = line.trim();
    const bullet = line.match(BULLET), heading = line.match(HEADING);
    if (bullet) { indent = bullet[1].length; body = bullet[2]; }
    else if (heading) { indent = heading[1].length - 100; body = heading[2]; }
    else if (marked && !BOX.test(body)) { skipped.push(body); continue; }

    let done = false;
    const box = body.match(BOX);
    if (box) { done = /[xX]/.test(box[1] ?? '') || /[☑✅]/.test(box[2] ?? ''); body = body.slice(box[0].length); }
    const title = clean(body);
    if (!title) continue;

    while (stack.length && stack[stack.length - 1] >= indent) stack.pop();
    if (!current) { current = { name: null, items: [] }; lists.push(current); }
    current.items.push({ title, done, depth: stack.length });
    stack.push(indent);
  }
  return { lists: lists.filter(l => l.items.length), skipped };
}

/** Turn parsed items into tasks, numbered after `startOrder` at the top level. */
export function toTasks(items: OutlineItem[], newId: () => string, startOrder = 0): Task[] {
  const path: string[] = [];
  const counts = new Map<string | null, number>([[null, startOrder]]);
  return items.map(({ title, done, depth }) => {
    const id = newId();
    const parent = depth ? path[depth - 1] : null;
    const order = (counts.get(parent) ?? 0) + 1;
    counts.set(parent, order);
    path.length = depth;
    path.push(id);
    return { id, parent, title, done, order };
  });
}

/**
 * Build the tree. A task whose parent is gone, or caught in a loop because two
 * offline devices moved things at once, is shown at the top level, never hidden.
 */
export function buildTree(tasks: Task[]): TaskNode[] {
  const sorted = [...tasks].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
  const byParent = new Map<string | null, Task[]>();
  const ids = new Set(tasks.map(t => t.id));
  for (const t of sorted) {
    const p = t.parent !== null && ids.has(t.parent) ? t.parent : null;
    byParent.set(p, [...(byParent.get(p) ?? []), t]);
  }
  const seen = new Set<string>();
  const grow = (t: Task): TaskNode => {
    seen.add(t.id);
    const children: TaskNode[] = [];
    for (const c of byParent.get(t.id) ?? []) if (!seen.has(c.id)) children.push(grow(c));
    return { ...t, children };
  };
  const roots = (byParent.get(null) ?? []).map(grow);
  for (const t of sorted) if (!seen.has(t.id)) roots.push(grow(t));
  return roots;
}

export function toOutline(name: string, tree: TaskNode[]): string {
  const lines = [`LIST: ${name}`];
  const walk = (nodes: TaskNode[], depth: number) => {
    for (const n of nodes) {
      lines.push(`${'  '.repeat(depth)}- ${n.done ? '[x] ' : ''}${n.title}`);
      walk(n.children, depth + 1);
    }
  };
  walk(tree, 0);
  return lines.join('\n');
}

export const flatten = (nodes: TaskNode[]): TaskNode[] => nodes.flatMap(n => [n, ...flatten(n.children)]);
