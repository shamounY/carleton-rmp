import { SHADOW_BASE, ensureTheme } from './theme';

const CSS = SHADOW_BASE + `
:host { margin: 10px 0 14px; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 14px;
  border: 1px solid var(--ccp-rule); border-radius: 10px; background: var(--ccp-paper); font-size: 13px; }
.brand { margin-right: 8px; font-weight: 700; font-size: 14px; letter-spacing: -.3px; }
.brand::after { content: '+'; color: var(--ccp-accent); }
.note { flex-basis: 100%; margin-top: 2px; color: var(--ccp-mute); font-size: 12.5px; line-height: 1.5; }
.note.warn { color: var(--ccp-wait); }
.note b { color: var(--ccp-ink); font-weight: 600; }
.note ul { margin: 4px 0 0 18px; padding: 0; }
`;

export interface Toolbar {
    host: HTMLElement;
    addButton: (label: string, onClick: (btn: HTMLButtonElement) => void, secondary?: boolean) => HTMLButtonElement;
    setNote: (html: string, warn?: boolean) => void;
}

/** Creates a shadow-root toolbar at the top of the page content and returns helpers to fill it. */
export const createToolbar = (title = 'Carleton Central'): Toolbar => {
    ensureTheme();
    const host = document.createElement('div');
    host.id = 'ccp-toolbar';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const bar = document.createElement('div');
    bar.className = 'bar';
    const label = document.createElement('span');
    label.className = 'brand';
    label.textContent = title;
    bar.appendChild(label);
    const note = document.createElement('div');
    note.className = 'note';
    note.hidden = true;
    shadow.append(style, bar);
    const container = document.querySelector('.pagebodydiv') ?? document.body;
    container.insertBefore(host, container.firstChild);
    return {
        host,
        addButton: (text, onClick, secondary = false) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = text;
            if (!secondary) b.className = 'primary';
            b.addEventListener('click', (e) => {
                e.preventDefault();
                onClick(b);
            });
            bar.insertBefore(b, note.parentNode ? note : null);
            return b;
        },
        setNote: (html, warn = false) => {
            if (!note.parentNode) bar.appendChild(note);
            note.hidden = !html;
            note.className = `note${warn ? ' warn' : ''}`;
            note.innerHTML = html;
        },
    };
};

/** Escapes text for use in innerHTML. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
