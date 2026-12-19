import { LinkOption, LinkRequirement, Meeting, Section } from '../types';
import { parseCarletonDate, parseDays, parseTimeRange } from '../time';

/** A parsed section together with the DOM rows that make up its group (main row, meeting rows, info rows, spacer). */
export interface SectionGroup {
    section: Section;
    rows: HTMLTableRowElement[];
    mainRow: HTMLTableRowElement;
    instructorCell: HTMLTableCellElement | null;
    /** The element holding the checkbox, if the section can be selected */
    checkbox: HTMLInputElement | null;
}

type ColumnKey = 'status' | 'crn' | 'subject' | 'section' | 'title' | 'credits' | 'schedule' | 'instructor';

/** Column positions of the logged-in layout; used when the header row cannot be found. */
const DEFAULT_COLUMNS: Record<ColumnKey, number> = {
    status: 1, crn: 2, subject: 3, section: 4, title: 5, credits: 6, schedule: 7, instructor: 11,
};

const norm = (s: string | null | undefined) => (s ?? '').replace(/[\s ]+/g, ' ').trim();

/**
 * Finds the column index of each field by reading the header row text (not the `width` attributes).
 * Falls back to the default logged-in column order.
 */
export const findColumns = (root: ParentNode): Record<ColumnKey, number> => {
    const rows = Array.from(root.querySelectorAll('tr'));
    for (const row of rows) {
        const texts = Array.from(row.cells).map((c) => norm(c.textContent));
        if (texts.includes('CRN') && texts.includes('Instructor')) {
            const idx = (name: string) => texts.indexOf(name);
            const cols = { ...DEFAULT_COLUMNS };
            if (idx('Status') >= 0) cols.status = idx('Status');
            cols.crn = idx('CRN');
            if (idx('Subject') >= 0) cols.subject = idx('Subject');
            if (idx('Section') >= 0) cols.section = idx('Section');
            if (idx('Title') >= 0) cols.title = idx('Title');
            if (idx('Credits') >= 0) cols.credits = idx('Credits');
            if (idx('Schedule') >= 0) cols.schedule = idx('Schedule');
            cols.instructor = idx('Instructor');
            return cols;
        }
    }
    return DEFAULT_COLUMNS;
};

/**
 * Parses "Also Register in: CHEM 1002 ATU and CHEM 1002 A1 or A2" into requirement groups.
 * Groups are separated by "and"; alternatives inside a group by "or".
 * A token without a course (e.g. the "A2" in "A1 or A2") inherits the course of the previous token.
 */
export const parseRequirements = (text: string): LinkRequirement[] => {
    const body = norm(text).replace(/^Also Register in:?/i, '').trim();
    if (!body) return [];
    const groups: LinkRequirement[] = [];
    let subject = '';
    let number = '';
    for (const part of body.split(/\s+and\s+/i)) {
        const options: LinkOption[] = [];
        for (const tok of part.split(/\s+or\s+/i)) {
            const m = tok.trim().match(/^(?:([A-Z]{3,4})\s+(\d{4}[A-Z]?)\s+)?([A-Z0-9]+)$/);
            if (!m) continue;
            if (m[1]) {
                subject = m[1];
                number = m[2];
            }
            if (!subject) continue;
            options.push({ subject, number, section: m[3] });
        }
        if (options.length) groups.push({ options });
    }
    return groups;
};

/**
 * Parses a meeting line such as
 * "Meeting Date: Jan 06, 2027 to Apr 09, 2027 Days: Mon Wed Time: 10:05 - 11:25 Building: Mackenzie Building Room: 4499".
 * Days, time, building and room may all be empty (online / TBA sections).
 */
export const parseMeetingLine = (text: string): Meeting | null => {
    const t = norm(text);
    const m = t.match(/^Meeting Date:\s*(.*?)\s+to\s+(.*?)\s+Days:\s*(.*?)\s*Time:\s*(.*?)\s*Building:\s*(.*?)\s*Room:\s*(.*)$/);
    if (!m) return null;
    const range = parseTimeRange(m[4]);
    const days = parseDays(m[3]);
    const building = m[5];
    const room = m[6];
    // "ONLINE SCHEDULED" sections (Building: ON Room: LINE) still meet live at a set time, so only meetings
    // without days or a time count as unscheduled.
    const online = !range || days.length === 0;
    return {
        days,
        start: range ? range[0] : null,
        end: range ? range[1] : null,
        building: building.toUpperCase() === 'ON' && room.toUpperCase() === 'LINE' ? 'Online' : building,
        room: building.toUpperCase() === 'ON' && room.toUpperCase() === 'LINE' ? '' : room,
        startDate: parseCarletonDate(m[1]),
        endDate: parseCarletonDate(m[2]),
        online,
    };
};

const isMainRow = (row: HTMLTableRowElement, crnIdx: number) => {
    const cell = row.cells[crnIdx];
    return !!cell && row.cells.length > crnIdx + 3 && /^\d{5}$/.test(norm(cell.textContent));
};

/**
 * Parses the logged-in search results page (or a fragment) into section groups.
 * Works on any Document / Element; also returns the DOM rows so callers can move or hide whole groups.
 */
export const parseSearchResults = (root: ParentNode): SectionGroup[] => {
    const cols = findColumns(root);
    const groups: SectionGroup[] = [];
    let current: SectionGroup | null = null;

    for (const row of Array.from(root.querySelectorAll('tr'))) {
        if (row.querySelector('tr')) continue; // layout rows containing tables
        if (isMainRow(row, cols.crn)) {
            const cells = row.cells;
            const subj = norm(cells[cols.subject]?.textContent).match(/^([A-Z]{3,4})\s+(\d{4}[A-Z]?)$/);
            const checkbox = row.querySelector<HTMLInputElement>('input[name="select_action"][type="checkbox"]');
            const section: Section = {
                crn: norm(cells[cols.crn].textContent),
                subject: subj ? subj[1] : norm(cells[cols.subject]?.textContent),
                number: subj ? subj[2] : '',
                section: norm(cells[cols.section]?.textContent),
                title: norm(cells[cols.title]?.textContent),
                credits: parseFloat(norm(cells[cols.credits]?.textContent)) || 0,
                scheduleType: norm(cells[cols.schedule]?.textContent),
                status: norm(cells[cols.status]?.textContent),
                instructor: norm(cells[cols.instructor]?.textContent),
                meetings: [],
                requirements: [],
            };
            current = {
                section,
                rows: [row],
                mainRow: row,
                instructorCell: cells[cols.instructor] ?? null,
                checkbox,
            };
            groups.push(current);
            continue;
        }
        if (!current) continue;
        const cells = row.cells;
        // Group rows: [nbsp, td colspan] detail rows or the single-cell spacer row.
        const detail = cells.length === 2 && cells[1].colSpan > 1 ? norm(cells[1].textContent) : null;
        const spacer = cells.length === 1 && cells[0].colSpan > 1;
        if (detail === null && !spacer) continue;
        current.rows.push(row);
        if (detail?.startsWith('Meeting Date')) {
            const mtg = parseMeetingLine(detail);
            if (mtg) current.section.meetings.push(mtg);
        } else if (detail?.startsWith('Also Register')) {
            current.section.requirements = parseRequirements(detail);
        } else if (detail?.startsWith('Section Information')) {
            current.section.info = detail.replace(/^Section Information:\s*/, '');
        }
        if (spacer) current = null;
    }
    return groups;
};

/** Convenience for callers that only need the data. */
export const parseSections = (root: ParentNode): Section[] => parseSearchResults(root).map((g) => g.section);
