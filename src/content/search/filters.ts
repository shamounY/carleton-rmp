import { getGroups } from './state';
import { getValue, setValue } from '../../shared/storage';
import { ratingsByName } from './rmp';
import { hasConflict } from './conflicts';
import { SectionGroup } from '../../shared/carleton/parseSearchResults';
import { parseClock } from '../../shared/time';
import { DayCode } from '../../shared/types';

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

const CSS = `
:host { display: block; margin: 8px 0; }
.bar { font: 13px system-ui, sans-serif; display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; padding: 8px 12px;
  border: 1px solid #b8c0c8; border-radius: 8px; background: #f5f7fa; color: #1f2933; }
.bar.dark { background: #1d232a; color: #e6ebf0; border-color: #36404b; }
label { display: inline-flex; gap: 4px; align-items: center; white-space: nowrap; }
input[type=time], select { font: inherit; padding: 1px 4px; }
.title { font-weight: 700; }
.count { margin-left: auto; opacity: .75; }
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
export const mountFilterBar = async (isDark: boolean) => {
    const groups = getGroups();
    if (!groups.length) return;
    const firstTable = groups[0].mainRow.closest('table');
    if (!firstTable) return;
    const originalOrder = groups.slice();
    const state: FilterState = { ...DEFAULT_STATE, ...(await getValue<Partial<FilterState>>(KEY, {})) };

    const host = document.createElement('div');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    const bar = document.createElement('div');
    bar.className = `bar${isDark ? ' dark' : ''}`;
    bar.innerHTML = `
        <span class="title">Filters</span>
        <label><input type="checkbox" id="full"> Hide full / closed</label>
        <label><input type="checkbox" id="conf"> Hide conflicts</label>
        <label>No classes before <input type="time" id="before"></label>
        <label>or after <input type="time" id="after"></label>
        <span id="days"></span>
        <label>Sort <select id="sort">
            <option value="original">Original order</option>
            <option value="rating">Instructor rating</option>
            <option value="start">Start time</option>
            <option value="section">Section</option>
        </select></label>
        <span class="count" id="count"></span>`;
    shadow.append(style, bar);
    const $ = <T extends HTMLElement>(id: string) => bar.querySelector<T>('#' + id)!;
    const daysBox = $('days');
    daysBox.append('Avoid: ');
    const dayInputs = DAYS.map(([code, label]) => {
        const l = document.createElement('label');
        const i = document.createElement('input');
        i.type = 'checkbox';
        i.value = code;
        l.append(i, ` ${label}`);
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
