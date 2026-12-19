import { SectionGroup } from '../../shared/carleton/parseSearchResults';
import { CourseDetails } from '../../shared/carleton/parseCourseDetails';
import { CentralClient, getCentralClient } from '../../shared/carleton/fetchSections';
import { getValue, setValue } from '../../shared/storage';
import { getGroups, getTermCode } from './state';

const memory = new Map<string, CourseDetails>();

const render = (d: CourseDetails): HTMLElement => {
    const box = document.createElement('div');
    box.className = 'ccp-details-cell';
    const add = (label: string, text: string) => {
        if (!text) return;
        const p = document.createElement('div');
        const b = document.createElement('b');
        b.textContent = `${label}: `;
        p.append(b, document.createTextNode(text));
        box.appendChild(p);
    };
    add('Description', d.description);
    add('Prerequisite(s)', d.prerequisites);
    add('Precludes', d.precludes.replace(/^Precludes additional credit for\s*/i, ''));
    add('Restrictions', d.restrictions.join(' | '));
    if (!box.childNodes.length) box.textContent = 'No details available.';
    return box;
};

/**
 * Adds a "Details" toggle under each course title. Clicking fetches the course page same-origin and inserts
 * description, prerequisites and precludes as an extra row of the section's group (so it moves/hides with it).
 */
export const addDetailsToggles = () => {
    const client = getCentralClient();
    const term = getTermCode();
    for (const group of getGroups()) {
        const link = group.mainRow.querySelector<HTMLAnchorElement>('a[href*="p_display_course_s"]');
        if (!link) continue;
        const titleCell = group.mainRow.cells[group.mainRow.cells.length > 5 ? 5 : 0];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ccp-btn';
        btn.textContent = '▸ Details';
        let row: HTMLTableRowElement | null = null;
        btn.addEventListener('click', async (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (row) {
                const hide = row.dataset.ccpCollapsed !== '1';
                row.dataset.ccpCollapsed = hide ? '1' : '0';
                row.style.display = hide ? 'none' : '';
                btn.textContent = hide ? '▸ Details' : '▾ Details';
                return;
            }
            btn.disabled = true;
            btn.textContent = 'Loading...';
            try {
                row = await insertDetails(group, client, link.getAttribute('href') ?? '', term);
                btn.textContent = '▾ Details';
            } catch {
                btn.textContent = '▸ Details (failed, retry)';
            } finally {
                btn.disabled = false;
            }
        });
        titleCell.appendChild(document.createElement('br'));
        titleCell.appendChild(btn);
    }
};

const insertDetails = async (group: SectionGroup, client: CentralClient, href: string, term: string): Promise<HTMLTableRowElement> => {
    const key = `details:${term}:${group.section.crn}`;
    let details = memory.get(key) ?? await getValue<CourseDetails | null>(key, null);
    if (!details) {
        details = await client.fetchCourseDetails(href);
        await setValue(key, details);
    }
    memory.set(key, details);
    const tr = document.createElement('tr');
    tr.bgColor = group.mainRow.getAttribute('bgcolor') ?? '';
    tr.appendChild(document.createElement('td'));
    const td = document.createElement('td');
    td.colSpan = group.mainRow.cells.length - 1;
    td.appendChild(render(details));
    tr.appendChild(td);
    // Insert before the spacer row so the spacer stays last in the group.
    const last = group.rows[group.rows.length - 1];
    if (last.cells.length === 1) {
        last.before(tr);
        group.rows.splice(group.rows.length - 1, 0, tr);
    } else {
        last.after(tr);
        group.rows.push(tr);
    }
    return tr;
};
