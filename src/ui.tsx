import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

interface Toast { text: string; undo?: () => void }
export interface Notify {
  say: (text: string, undo?: () => void) => void;
  /** Run a save and report it if it fails. */
  save: (work: Promise<unknown>) => void;
}
const NotifyContext = createContext<Notify>(null!);
export const useNotify = () => useContext(NotifyContext);

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function NotifyProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [notify] = useState<Notify>(() => {
    const say: Notify['say'] = (text, undo) => setToast({ text, undo });
    return { say, save: work => { work.catch(e => say('Could not save: ' + message(e))); } };
  });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 12000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);
  return (
    <NotifyContext value={notify}>
      {children}
      <div className="toast-area" role="status">
        {toast && (
          <div className="toast">
            <span>{toast.text}</span>
            {toast.undo && <button type="button" onClick={() => { const { undo } = toast; setToast(null); undo!(); }}>Undo</button>}
          </div>
        )}
      </div>
    </NotifyContext>
  );
}

/** Text you edit in place: Enter or clicking away saves, Escape cancels. */
export function EditableText({ value, onSave, className, label }: {
  value: string; onSave: (v: string) => void; className: string; label: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current!;
    if (document.activeElement !== el && el.textContent !== value) el.textContent = value;
  }, [value]);
  return (
    <span
      ref={ref} className={className} contentEditable="plaintext-only" suppressContentEditableWarning
      role="textbox" aria-label={label} spellCheck={false}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.currentTarget.textContent = value; e.currentTarget.blur(); }
      }}
      onBlur={e => {
        const next = (e.currentTarget.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (next && next !== value) onSave(next);
        else e.currentTarget.textContent = value;
      }}
    />
  );
}

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return; } catch { /* older browsers: below */ }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.cssText = 'position:fixed;opacity:0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('This browser blocked copying.');
}

const paths = {
  copy: <><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  paste: <><rect x="5" y="5" width="14" height="16" rx="2.5" /><path d="M9 5V3h6v2M12 10v6M9 13h6" /></>,
  check: <path d="M5 13l4 4L19 7" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  plus: <path d="M12 5v14M5 12h14" />,
  sidebar: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></>,
  pencil: <><path d="M4 20h4L19 9l-4-4L4 16v4z" /><path d="M13.5 6.5l4 4" /></>,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />,
  layers: <><path d="M12 3l9 5-9 5-9-5 9-5z" /><path d="M3 13l9 5 9-5" /></>,
  eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="M3 3l18 18" /><path d="M10.6 6.1A10 10 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.6 6.6A17 17 0 0 0 2 12s3.5 6 10 6a9.8 9.8 0 0 0 4.4-1" /></>,
  undo: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></>,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1-3h10l1 3M6 7l1 13h10l1-13" />,
};
export const Icon = ({ name }: { name: keyof typeof paths }) => (
  <svg className="svg" viewBox="0 0 24 24" aria-hidden="true">{paths[name]}</svg>
);

/** The Tidy mark: a rounded tile with a check. Matches public/favicon.svg and the app icons. */
export const Logo = ({ size = 28 }: { size?: number }) => (
  <svg className="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="7" fill="var(--accent)" />
    <path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke="var(--on-accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
