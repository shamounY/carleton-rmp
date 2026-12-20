/**
 * Shared look for everything the extension adds to Carleton Central pages. Central has no dark mode, so these
 * additions are light and use the same tokens as the planner's light theme. The one exception is the RMP rating card,
 * which follows the popup's light/dark setting (see search/rmp.ts and .ccp-tip.ccp-dark in search/search.css).
 *
 * Custom properties inherit into shadow roots, and @font-face rules in the document apply inside them, so this
 * one stylesheet serves page-level additions (rating badges, buttons) and shadow-root UI (filter bar, toolbar).
 */
const STYLE_ID = 'ccp-theme';

export const FONT = "'CCP Geist', system-ui, -apple-system, 'Segoe UI', sans-serif";
export const MONO = "'CCP Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace";

const css = () => {
    const url = (file: string) => (typeof chrome !== 'undefined' && chrome.runtime?.getURL ? chrome.runtime.getURL(`fonts/${file}`) : '');
    return `
@font-face { font-family: 'CCP Geist'; src: url(${url('geist-latin-wght-normal.woff2')}) format('woff2-variations'); font-weight: 100 900; font-style: normal; font-display: swap; }
@font-face { font-family: 'CCP Geist Mono'; src: url(${url('geist-mono-latin-wght-normal.woff2')}) format('woff2-variations'); font-weight: 100 900; font-style: normal; font-display: swap; }
:root {
    --ccp-paper: #ffffff;
    --ccp-wash: #f6f7f9;
    --ccp-sunk: #eceef2;
    --ccp-ink: #1d1f27;
    --ccp-mute: #6c7080;
    --ccp-rule: #e3e5eb;
    --ccp-field: #d3d6de;
    --ccp-accent: #c8102e;
    --ccp-good: #23825f;
    --ccp-wait: #a8741c;
    /* Middle ratings (3 to 3.9): a clear yellow, kept separate from the amber used for warning text. Below 3:1 on white, which is fine because the score is always printed next to it. */
    --ccp-mid: #f2c21b;
    --ccp-shadow: 0 16px 48px #1d1f271f, 0 2px 8px #1d1f270f;
    --ccp-font: ${FONT};
    --ccp-mono: ${MONO};
}`;
};

/** Adds the fonts and colour tokens to the page once. */
export const ensureTheme = () => {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css();
    (document.head ?? document.documentElement).appendChild(style);
};

/** Shared control styles for shadow-root UI (filter bar, toolbar). */
export const SHADOW_BASE = `
:host { all: initial; display: block; font-family: var(--ccp-font); color: var(--ccp-ink); }
* { box-sizing: border-box; }
button { font: 500 13px/1 var(--ccp-font); display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 13px;
  border: 1px solid var(--ccp-field); border-radius: 7px; background: var(--ccp-paper); color: var(--ccp-ink); cursor: pointer; white-space: nowrap; }
button:hover:not(:disabled) { border-color: var(--ccp-ink); }
button.primary { background: var(--ccp-accent); border-color: var(--ccp-accent); color: #fff; font-weight: 600; }
button.primary:hover:not(:disabled) { border-color: var(--ccp-accent); filter: brightness(1.08); }
button:disabled { opacity: .5; cursor: default; }
:focus-visible { outline: 2px solid var(--ccp-accent); outline-offset: 2px; }
input[type=time], select { font: 400 13px var(--ccp-font); min-height: 32px; padding: 0 8px; border: 1px solid var(--ccp-rule);
  border-radius: 7px; background: var(--ccp-wash); color: var(--ccp-ink); }
input[type=time] { font-family: var(--ccp-mono); font-size: 12px; }
input[type=time]:hover, select:hover { border-color: var(--ccp-field); }
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
`;
