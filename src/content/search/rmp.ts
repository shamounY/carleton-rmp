import { getProfessorRating, ProfessorRating, ratingTone } from '../utils';
import { parseSearchResults } from '../../shared/carleton/parseSearchResults';

/** Average ratings of professors found so far (name -> avgRating). Used by the filter bar's rating sort. */
export const ratingsByName: Record<string, number | null> = {};

/** Finds instructor cells from the parsed result rows; falls back to the old width-based selector. */
const findInstructorCells = (): Element[] => {
    const cells = parseSearchResults(document)
        .map((g) => g.instructorCell)
        .filter((c): c is HTMLTableCellElement => !!c);
    if (cells.length) return cells;
    return Array.from(document.querySelectorAll('td[width="9%"]:last-child'));
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
};

const num = (v: unknown): number | null => {
    const n = Number(v);
    return v === null || v === undefined || v === '' || !Number.isFinite(n) ? null : n;
};

let tipCount = 0;

/* The rating card follows the popup's light/dark choice (themePreference), falling back to the system setting.
   Only the card is themed; the rest of the Central add-ons stay light. */
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
let themePreference: unknown;
const tipIsDark = () => (themePreference === 'dark' || themePreference === 'light' ? themePreference === 'dark' : systemDark.matches);
const applyTipTheme = () => {
    const dark = tipIsDark();
    document.querySelectorAll('.ccp-tip').forEach((t) => t.classList.toggle('ccp-dark', dark));
};
chrome.storage.local.get(['themePreference'], (r) => { themePreference = r.themePreference; applyTipTheme(); });
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !('themePreference' in changes)) return;
    themePreference = changes.themePreference.newValue;
    applyTipTheme();
});
systemDark.addEventListener('change', applyTipTheme);

// Close any open rating card when filtering or sorting moves rows around under it.
const closeTips = () => document.querySelectorAll('.ccp-tip.is-open').forEach((t) => t.classList.remove('is-open'));
document.addEventListener('ccp-filtered', closeTips);
window.addEventListener('scroll', closeTips, { passive: true, capture: true });

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Icon link that searches carleton.ca for the prof's faculty page. Profile URLs carry a department slug
 * (carleton.ca/scs/people/robert-collier/) that Central doesn't expose, so a site-scoped search is the
 * reliable route: the top hit is almost always the profile.
 */
const buildProfileLink = (profName: string): HTMLAnchorElement => {
    const a = el('a', 'ccp-tip-profile');
    a.href = `https://www.google.com/search?q=${encodeURIComponent(`"${profName}" site:carleton.ca people`)}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = `Find ${profName} on carleton.ca`;
    a.setAttribute('aria-label', a.title);

    // Person silhouette.
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '13');
    svg.setAttribute('height', '13');
    svg.setAttribute('aria-hidden', 'true');
    const head = document.createElementNS(SVG_NS, 'circle');
    head.setAttribute('cx', '8');
    head.setAttribute('cy', '5');
    head.setAttribute('r', '3');
    const body = document.createElementNS(SVG_NS, 'path');
    body.setAttribute('d', 'M2.5 14.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5');
    for (const s of [head, body]) {
        s.setAttribute('fill', 'none');
        s.setAttribute('stroke', 'currentColor');
        s.setAttribute('stroke-width', '1.6');
        s.setAttribute('stroke-linecap', 'round');
        svg.appendChild(s);
    }
    a.appendChild(svg);
    return a;
};

/** Builds the rating chip and its hover / focus card. */
const buildRating = (profName: string, info: ProfessorRating): HTMLElement => {
    const rating = num(info.avgRating) ?? 0;
    const tone = `ccp-${ratingTone(rating)}`;
    const difficulty = num(info.avgDifficulty);
    const again = num(info.wouldTakeAgainPercent);
    const count = num(info.numRatings);
    const id = `ccp-tip-${++tipCount}`;

    const wrap = el('div', 'ccp-rating');
    const chip = el('span', `ccp-score ${tone}`);
    chip.appendChild(el('span', undefined, rating.toFixed(1)));
    chip.tabIndex = 0;
    chip.setAttribute('aria-describedby', id);
    chip.setAttribute('aria-label', `RateMyProfessors rating ${rating.toFixed(1)} out of 5`);

    const tip = el('div', `ccp-tip ${tone}`);
    tip.classList.toggle('ccp-dark', tipIsDark());
    tip.id = id;
    tip.setAttribute('role', 'tooltip');
    const head = el('div', 'ccp-tip-head');
    head.append(el('div', 'ccp-tip-name', profName), buildProfileLink(profName));
    tip.appendChild(head);
    const score = el('div', 'ccp-tip-score');
    score.append(el('b', undefined, rating.toFixed(1)), el('span', undefined, '/ 5'), el('i'));
    tip.appendChild(score);
    tip.appendChild(el('div', 'ccp-tip-sub', count ? `Overall quality from ${count} ${count === 1 ? 'rating' : 'ratings'}` : 'Overall quality'));
    const metric = (label: string, value: string, fill: number) => {
        const m = el('div', 'ccp-tip-metric');
        const head = el('div');
        head.append(el('span', undefined, label), el('span', undefined, value));
        const bar = el('div', 'ccp-tip-bar');
        const f = el('span');
        f.style.width = `${Math.max(0, Math.min(100, fill))}%`;
        bar.appendChild(f);
        m.append(head, bar);
        tip.appendChild(m);
    };
    metric('Difficulty', difficulty !== null ? `${difficulty.toFixed(1)} / 5` : 'No data', difficulty !== null ? (difficulty / 5) * 100 : 0);
    metric('Would take again', again !== null && again > 0 ? `${Math.round(again)}%` : 'No data', again !== null && again > 0 ? again : 0);
    if (info.legacyId) {
        const a = el('a', undefined, 'View on RateMyProfessors');
        a.href = `https://www.ratemyprofessors.com/professor/${encodeURIComponent(String(info.legacyId))}`;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        tip.appendChild(a);
    }
    // The card lives on <body> so table cells cannot clip it.
    document.body.appendChild(tip);

    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const show = () => {
        clearTimeout(hideTimer);
        const r = chip.getBoundingClientRect();
        const w = tip.offsetWidth;
        const h = tip.offsetHeight;
        // Open to the left of the chip, top-aligned with it, so the card never covers the filter bar above the
        // results; flip upward near the bottom of the window.
        let left = r.left - w - 10;
        if (left < 8) left = Math.min(window.innerWidth - w - 8, r.right + 10);
        let top = r.top - 12;
        if (top + h > window.innerHeight - 8) top = Math.max(8, window.innerHeight - h - 8);
        tip.style.left = `${Math.max(8, left)}px`;
        tip.style.top = `${top}px`;
        tip.classList.add('is-open');
    };
    const hide = () => {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => tip.classList.remove('is-open'), 120);
    };
    chip.addEventListener('mouseenter', show);
    chip.addEventListener('mouseleave', hide);
    chip.addEventListener('focus', show);
    chip.addEventListener('blur', hide);
    chip.addEventListener('keydown', (e) => { if (e.key === 'Escape') tip.classList.remove('is-open'); });
    tip.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    tip.addEventListener('mouseleave', hide);

    wrap.appendChild(chip);
    return wrap;
};

/**
 * Adds RateMyProfessors ratings next to every instructor name.
 * Resolves once every rating lookup has finished.
 */
export const runRmp = async (): Promise<void> => {
    const professorCells = findInstructorCells();

    await Promise.all(Array.from(professorCells).map(async (prof) => {
        const profName = prof.textContent?.trim();
        if (!profName || profName === 'Instructor') return;

        const profInfo = await getProfessorRating(profName);
        ratingsByName[profName] = profInfo ? num(profInfo.avgRating) : null;
        document.dispatchEvent(new CustomEvent('ccp-ratings'));

        // Wrap the name so the rating sits directly under it, lined up with its start.
        const wrap = el('span', 'ccp-instructor');
        wrap.append(...Array.from(prof.childNodes));
        wrap.appendChild(profInfo && num(profInfo.avgRating) ? buildRating(profName, profInfo) : el('span', 'ccp-norating', 'No rating'));
        prof.appendChild(wrap);
    }));
};
