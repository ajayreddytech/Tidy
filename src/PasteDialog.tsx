import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react';
import { parseOutline, type Outline } from './outline.ts';

export type PasteMode = 'add' | 'replace' | 'new';

/** A list copied as formatted text loses its nesting as plain text, so rebuild it from the HTML. */
function outlineFromHtml(html: string): string | null {
  const page = new DOMParser().parseFromString(html, 'text/html');
  if (page.querySelector('pre') || !page.querySelector('li li')) return null;
  const lines: string[] = [];
  const walk = (el: Element, depth: number) => {
    for (const child of el.children) {
      if (child.tagName === 'LI') {
        const own = child.cloneNode(true) as Element;
        own.querySelectorAll('ul,ol').forEach(x => x.remove());
        const done = own.querySelector('input[type=checkbox]')?.hasAttribute('checked');
        lines.push(`${'  '.repeat(depth)}- ${done ? '[x] ' : ''}${(own.textContent ?? '').replace(/\s+/g, ' ').trim()}`);
        walk(child, depth + 1);
      } else walk(child, depth);
    }
  };
  walk(page.body, 0);
  return lines.join('\n');
}

export function PasteDialog({ pageName, pageEmpty, onClose, onUse }: {
  pageName: string | null; pageEmpty: boolean; onClose: () => void;
  onUse: (lists: Outline[], mode: PasteMode) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const { lists, skipped } = useMemo(() => parseOutline(text), [text]);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); }, []);

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const outline = outlineFromHtml(e.clipboardData.getData('text/html'));
    if (!outline) return;
    e.preventDefault();
    setText(outline);
  };

  const total = lists.reduce((n, l) => n + l.items.length, 0);
  const single = lists.length === 1 && pageName !== null;
  const use = (mode: PasteMode) => () => onUse(lists, mode);
  return (
    <dialog ref={ref} className="paste" aria-labelledby="paste-title" onClose={onClose}>
      <h2 id="paste-title">Paste the AI's answer</h2>
      <textarea autoFocus value={text} onChange={e => setText(e.target.value)} onPaste={onPaste} spellCheck={false}
        aria-label="The AI's answer" placeholder={'LIST: Goa Trip\n- Book flights\n- Packing\n  - Clothes'} />
      {total > 0 && (
        <div className="preview" aria-label="Preview">
          {lists.map((l, i) => (
            <section key={i}>
              <h3>{l.name ?? 'No list name'} <small>{l.items.length} {l.items.length === 1 ? 'task' : 'tasks'}</small></h3>
              {l.items.map((t, k) => (
                <div key={k} className={'p-item' + (t.done ? ' done' : '') + (t.depth ? '' : ' top')} style={{ paddingLeft: t.depth * 20 }}>{t.title}</div>
              ))}
            </section>
          ))}
        </div>
      )}
      {skipped.length > 0 && <p className="note">Left out {skipped.length} {skipped.length === 1 ? 'line' : 'lines'} that did not look like a task, starting with “{skipped[0].slice(0, 80)}”.</p>}
      {text.trim() && !total && <p className="note">No tasks found in this text.</p>}
      <div className="buttons">
        <button type="button" className="btn quiet" onClick={() => ref.current!.close()}>Cancel</button>
        {single && !pageEmpty && <button type="button" className="btn" onClick={use('replace')}>Replace this page</button>}
        {single && <button type="button" className={'btn' + (pageEmpty ? ' main' : '')} onClick={use('add')}>Add to this page</button>}
        <button type="button" className={'btn' + (single && pageEmpty ? '' : ' main')} disabled={!total} onClick={use('new')}>
          {lists.length > 1 ? `Make ${lists.length} new pages` : 'Make a new page'}
        </button>
      </div>
    </dialog>
  );
}
