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
  download: <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  sidebar: <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></>,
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
