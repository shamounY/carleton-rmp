import { SectionGroup } from '../../shared/carleton/parseSearchResults';
import { CourseDetails } from '../../shared/carleton/parseCourseDetails';
import { CentralClient, getCentralClient } from '../../shared/carleton/fetchSections';
import { getValue, setValue } from '../../shared/storage';
import { getGroups, getTermCode } from './state';

const memory = new Map<string, CourseDetails>();

const CHEVRON = '<svg width="10" height="10" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3l5 5-5 5"/></svg>';

/** Sets the Details button's label (chevron + text) and expanded state. */
const label = (btn: HTMLButtonElement, text: string, expanded: boolean, failed = false) => {
    btn.innerHTML = `${CHEVRON}<span></span>`;
    btn.querySelector('span')!.textContent = text;
    btn.setAttribute('aria-expanded', String(expanded));
    btn.classList.toggle('is-failed', failed);
};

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
        label(btn, 'Details', false);
        let row: HTMLTableRowElement | null = null;
        btn.addEventListener('click', async (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            if (row) {
                const hide = row.dataset.ccpCollapsed !== '1';
                row.dataset.ccpCollapsed = hide ? '1' : '0';
                row.style.display = hide ? 'none' : '';
                label(btn, 'Details', !hide);
                return;
            }
            btn.disabled = true;
            label(btn, 'Loading', false);
            try {
                row = await insertDetails(group, client, link.getAttribute('href') ?? '', term);
                label(btn, 'Details', true);
            } catch {
                label(btn, 'Couldn\'t load. Retry', false, true);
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
