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
        btn.textContent = inPlanner() ? '✓ In planner' : '+ Planner';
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
            btn.textContent = '✓ In planner';
        });
        cell.appendChild(document.createElement('br'));
        cell.appendChild(btn);
    }
};
