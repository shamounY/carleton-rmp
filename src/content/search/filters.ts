import { getGroups } from './state';
import { getValue, setValue } from '../../shared/storage';
import { ratingsByName } from './rmp';
import { hasConflict } from './conflicts';
import { SectionGroup } from '../../shared/carleton/parseSearchResults';
import { parseClock } from '../../shared/time';
import { DayCode } from '../../shared/types';
import { SHADOW_BASE, ensureTheme } from '../theme';

interface FilterState {
    hideFull: boolean;
    hideConflicts: boolean;
    /** "HH:MM" or "" */
    notBefore: string;
    notAfter: string;
    avoidDays: DayCode[];
    sort: 'original' | 'rating' | 'start' | 'section';
}

const DEFAULT_STATE: FilterState = { hideFull: false, hideConflicts: false, notBefore: '', notAfter: '', avoidDays: [], sort: 'original' };
const KEY = 'filters:state';

const CSS = SHADOW_BASE + `
:host { margin: 10px 0 12px; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; padding: 10px 14px;
  border: 1px solid var(--ccp-rule); border-radius: 10px; background: var(--ccp-paper); font-size: 13px; }
.title { font-weight: 600; font-size: 14px; letter-spacing: -.1px; }
.group { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.label { color: var(--ccp-mute); }
.chip { position: relative; display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 0 12px; border-radius: 999px;
  border: 1px solid var(--ccp-field); background: var(--ccp-paper); cursor: pointer; user-select: none; transition: background-color .12s, border-color .12s; }
.chip:hover { border-color: var(--ccp-ink); }
.chip input { position: absolute; opacity: 0; pointer-events: none; }
.chip:has(input:checked) { background: var(--ccp-ink); border-color: var(--ccp-ink); color: var(--ccp-paper); }
.chip:has(input:focus-visible) { outline: 2px solid var(--ccp-accent); outline-offset: 2px; }
.day { min-width: 34px; min-height: 30px; padding: 0; justify-content: center; border-radius: 7px; font-size: 12.5px; }
.chip svg { display: none; }
.chip:has(input:checked) svg { display: block; }
input[type=time] { width: 92px; padding: 0 6px; }
input[type=time]::-webkit-calendar-picker-indicator { display: none; }
.count { margin-left: auto; color: var(--ccp-mute); font-variant-numeric: tabular-nums; }
`;

const DAYS: [DayCode, string][] = [['M', 'Mon'], ['T', 'Tue'], ['W', 'Wed'], ['R', 'Thu'], ['F', 'Fri']];

const isFull = (s: string) => /^(full|waitlist full|closed|cancel)/i.test(s.trim());

const passes = (g: SectionGroup, f: FilterState): boolean => {
    if (f.hideFull && isFull(g.section.status)) return false;
    if (f.hideConflicts && hasConflict(g.mainRow)) return false;
    const before = f.notBefore ? parseClock(f.notBefore) : null;
    const after = f.notAfter ? parseClock(f.notAfter) : null;
    for (const m of g.section.meetings) {
        if (m.online) continue;
        if (before !== null && m.start !== null && m.start < before) return false;
        if (after !== null && m.end !== null && m.end > after) return false;
        if (f.avoidDays.some((d) => m.days.includes(d))) return false;
    }
    return true;
};

const firstStart = (g: SectionGroup) => g.section.meetings.find((m) => m.start !== null)?.start ?? 9999;

/**
 * Filter + sort bar rendered in a shadow root above the results. Hiding and sorting operate on whole row groups
 * (main row, meeting rows, info rows, spacer) so a section is never split.
 */
export const mountFilterBar = async () => {
    const groups = getGroups();
    if (!groups.length) return;
    const firstTable = groups[0].mainRow.closest('table');
    if (!firstTable) return;
    const originalOrder = groups.slice();
    const state: FilterState = { ...DEFAULT_STATE, ...(await getValue<Partial<FilterState>>(KEY, {})) };

    ensureTheme();
    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const bar = document.createElement('div');
    bar.className = 'bar';
    const check = '<svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>';
    bar.innerHTML = `
        <span class="title">Filters</span>
        <span class="group">
            <label class="chip"><input type="checkbox" id="full">${check}Hide full</label>
            <label class="chip"><input type="checkbox" id="conf">${check}Hide conflicts</label>
        </span>
        <span class="group"><span class="label">Classes from</span><input type="time" id="before" aria-label="No classes before">
            <span class="label">to</span><input type="time" id="after" aria-label="No classes after"></span>
        <span class="group" id="days" role="group" aria-label="Days to skip"><span class="label">Skip</span></span>
        <label class="group"><span class="label">Sort by</span><select id="sort">
            <option value="original">Carleton's order</option>
            <option value="rating">Instructor rating</option>
            <option value="start">Start time</option>
            <option value="section">Section</option>
        </select></label>
        <span class="count" id="count" aria-live="polite"></span>`;
    shadow.append(style, bar);
    const $ = <T extends HTMLElement>(id: string) => bar.querySelector<T>('#' + id)!;
    const daysBox = $('days');
    const dayInputs = DAYS.map(([code, label]) => {
        const l = document.createElement('label');
        l.className = 'chip day';
        l.title = `Hide sections that meet on ${label}`;
        const i = document.createElement('input');
        i.type = 'checkbox';
        i.value = code;
        i.setAttribute('aria-label', `Skip ${label}`);
        l.append(i, label.slice(0, 2));
        daysBox.appendChild(l);
        return i;
    });
    firstTable.parentElement!.insertBefore(host, firstTable);

    $<HTMLInputElement>('full').checked = state.hideFull;
    $<HTMLInputElement>('conf').checked = state.hideConflicts;
    $<HTMLInputElement>('before').value = state.notBefore;
    $<HTMLInputElement>('after').value = state.notAfter;
    $<HTMLSelectElement>('sort').value = state.sort;
    dayInputs.forEach((i) => (i.checked = state.avoidDays.includes(i.value as DayCode)));

    let everSorted = false;
    const apply = () => {
        let shown = 0;
        for (const g of groups) {
            const ok = passes(g, state);
            if (ok) shown++;
            g.rows.forEach((r) => { r.style.display = ok && r.dataset.ccpCollapsed !== '1' ? '' : 'none'; });
        }
        $('count').textContent = `${shown} of ${groups.length} sections`;
        document.dispatchEvent(new CustomEvent('ccp-filtered'));
        // Sort: reinsert group rows in order after the first group's position.
        const sorted = originalOrder.slice();
        if (state.sort === 'rating') {
            sorted.sort((a, b) => (ratingsByName[b.section.instructor] ?? -1) - (ratingsByName[a.section.instructor] ?? -1));
        } else if (state.sort === 'start') {
            sorted.sort((a, b) => firstStart(a) - firstStart(b));
        } else if (state.sort === 'section') {
            sorted.sort((a, b) => `${a.section.subject} ${a.section.number} ${a.section.section}`.localeCompare(`${b.section.subject} ${b.section.number} ${b.section.section}`, undefined, { numeric: true }));
        }
        if (state.sort === 'original' && !everSorted) return;
        everSorted = true;
        const tbody = originalOrder[0].mainRow.parentElement!;
        const sameParent = sorted.every((g) => g.mainRow.parentElement === tbody);
        if (!sameParent) return;
        for (const g of sorted) g.rows.forEach((r) => tbody.appendChild(r));
    };

    const save = () => setValue(KEY, state);
    const read = () => {
        state.hideFull = $<HTMLInputElement>('full').checked;
        state.hideConflicts = $<HTMLInputElement>('conf').checked;
        state.notBefore = $<HTMLInputElement>('before').value;
        state.notAfter = $<HTMLInputElement>('after').value;
        state.sort = $<HTMLSelectElement>('sort').value as FilterState['sort'];
        state.avoidDays = dayInputs.filter((i) => i.checked).map((i) => i.value as DayCode);
        save();
        apply();
    };
    bar.addEventListener('change', read);
    // The rating sort needs ratings that arrive after the page loads.
    document.addEventListener('ccp-conflicts', () => apply());
    document.addEventListener('ccp-ratings', () => { if (state.sort === 'rating') apply(); });
    apply();
};
