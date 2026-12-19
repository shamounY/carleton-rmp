const CSS = `
:host { display: block; margin: 8px 0; }
.bar { font: 13px system-ui, sans-serif; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 8px 12px;
  border: 1px solid #b8c0c8; border-radius: 8px; background: #f5f7fa; color: #1f2933; }
.bar.dark { background: #1d232a; color: #e6ebf0; border-color: #36404b; }
button { font: inherit; padding: 5px 12px; border-radius: 6px; border: 1px solid #2f6fed; background: #2f6fed; color: #fff; cursor: pointer; }
button.secondary { background: transparent; color: inherit; border-color: currentColor; }
button:disabled { opacity: .55; cursor: default; }
.note { flex-basis: 100%; font-size: 12px; line-height: 1.45; }
.note.warn { color: #b45309; }
.note ul { margin: 4px 0 0 18px; padding: 0; }
`;

export interface Toolbar {
    host: HTMLElement;
    addButton: (label: string, onClick: (btn: HTMLButtonElement) => void, secondary?: boolean) => HTMLButtonElement;
    setNote: (html: string, warn?: boolean) => void;
}

/** Creates a shadow-root toolbar at the top of the page content and returns helpers to fill it. */
export const createToolbar = (dark: boolean, title = 'Carleton Central+'): Toolbar => {
    const host = document.createElement('div');
    host.id = 'ccp-toolbar';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const bar = document.createElement('div');
    bar.className = `bar${dark ? ' dark' : ''}`;
    const label = document.createElement('strong');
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
            if (secondary) b.className = 'secondary';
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
