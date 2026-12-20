import { getGroups, getTermCode } from './state';
import { getPlanner, setPlanner } from '../../shared/storage';
import { courseKey } from '../../shared/types';

/**
 * Adds a "+ Planner" button to the first section of each course on the page. Clicking saves the course and
 * the sections visible on this page into planner:<term>.
 */
export const addPlannerButtons = async () => {
    const term = getTermCode();
    if (!term) return;
    const groups = getGroups();
    const planner = await getPlanner(term);
    const seen = new Set<string>();
    for (const group of groups) {
        const s = group.section;
        const key = courseKey(s);
        if (seen.has(key) || !s.number) continue;
        seen.add(key);
        const cell = group.mainRow.cells[3];
        if (!cell) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ccp-btn';
        const inPlanner = () => planner.courses.some((c) => c.subject === s.subject && c.number === s.number);
        const PLUS = '<svg width="10" height="10" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 3v10M3 8h10"/></svg>';
        const CHECK = '<svg width="10" height="10" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3L13 4.5"/></svg>';
        const render = (on: boolean) => {
            btn.innerHTML = on ? `${CHECK}<span>In planner</span>` : `${PLUS}<span>Planner</span>`;
            btn.classList.toggle('is-on', on);
            btn.title = on ? `${key} is in your schedule planner` : `Add ${key} to your schedule planner`;
        };
        render(inPlanner());
        btn.addEventListener('click', async (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            const state = await getPlanner(term);
            if (!state.courses.some((c) => c.subject === s.subject && c.number === s.number)) {
                state.courses.push({ subject: s.subject, number: s.number });
            }
            state.sections[key] = groups.map((g) => g.section).filter((x) => courseKey(x) === key).map((x) => ({ ...x, term }));
            await setPlanner(term, state);
            planner.courses = state.courses;
            render(true);
        });
        cell.appendChild(document.createElement('br'));
        cell.appendChild(btn);
    }
};
