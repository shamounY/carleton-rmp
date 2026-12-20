import { Meeting, Section } from '../types';
import { parseCarletonDate, parseDays, parseTimeRange } from '../time';
import { termCodeFromName } from '../academicDates';

const norm = (s: string | null | undefined) => (s ?? '').replace(/[\s ]+/g, ' ').trim();

/** Splits "Azrieli Theatre 102" into building + room; "ON LINE" is online. */
export const splitWhere = (where: string): { building: string; room: string; online: boolean } => {
    const w = norm(where);
    if (!w || /^(ON ?LINE|TBA)$/i.test(w)) return { building: w ? 'Online' : '', room: '', online: true };
    const m = w.match(/^(.*?)\s+(\S*\d\S*)$/);
    return m ? { building: m[1], room: m[2], online: false } : { building: w, room: '', online: false };
};

/**
 * Parses `bwskfshd.P_CrseSchdDetl`: for each course a `table.datadisplaytable` whose first row is the
 * title ("Introduction to Artificial Intelligence - COMP 3106 - A") followed by label/value rows, then a
 * table captioned "Scheduled Meeting Times" (Type | Time | Days | Where | Date Range | Schedule Type | Instructors).
 */
export const parseDetailSchedule = (doc: Document): Section[] => {
    const sections: Section[] = [];
    let current: Section | null = null;

    for (const table of Array.from(doc.querySelectorAll<HTMLTableElement>('table.datadisplaytable'))) {
        const caption = norm(table.querySelector('caption')?.textContent);
        const titleCell = table.querySelector('th.ddtitle');
        if (titleCell && !caption) {
            const m = norm(titleCell.textContent).match(/^(.*) - ([A-Z]{3,4}) (\d{4}[A-Z]?) - (\S+)$/);
            if (!m) {
                current = null;
                continue;
            }
            const fields: Record<string, string> = {};
            for (const row of Array.from(table.rows)) {
                if (row.cells.length === 2) fields[norm(row.cells[0].textContent).replace(/:$/, '')] = norm(row.cells[1].textContent);
            }
            current = {
                crn: fields['CRN'] ?? '',
                subject: m[2],
                number: m[3],
                section: m[4],
                title: m[1],
                credits: parseFloat(fields['Credits'] ?? '') || 0,
                scheduleType: '',
                status: fields['Status'] ?? '',
                instructor: fields['Assigned Instructor'] ? Array.from(new Set(fields['Assigned Instructor'].split(',').map(norm))).join(', ') : '',
                meetings: [],
                requirements: [],
                term: termCodeFromName(fields['Associated Term'] ?? '') ?? undefined,
            };
            sections.push(current);
        } else if (caption === 'Scheduled Meeting Times' && current) {
            const header = Array.from(table.rows[0]?.cells ?? []).map((c) => norm(c.textContent));
            const col = (n: string) => header.indexOf(n);
            for (const row of Array.from(table.rows).slice(1)) {
                if (row.cells.length < header.length) continue;
                const get = (n: string) => norm(row.cells[col(n)]?.textContent);
                const range = parseTimeRange(get('Time'));
                const where = splitWhere(get('Where'));
                const dates = get('Date Range').split(/\s+-\s+/);
                const instructors = get('Instructors').split(',').map((s) => norm(s.replace(/\(P\)/, ''))).filter((s) => s && s !== 'TBA');
                const meeting: Meeting = {
                    days: parseDays(get('Days')),
                    start: range ? range[0] : null,
                    end: range ? range[1] : null,
                    building: where.building,
                    room: where.room,
                    startDate: parseCarletonDate(dates[0] ?? ''),
                    endDate: parseCarletonDate(dates[1] ?? ''),
                    type: get('Type'),
                    instructors,
                    // An ON LINE room with a set time is a live online class; only untimed meetings are unscheduled.
                    online: !range || parseDays(get('Days')).length === 0,
                };
                current.meetings.push(meeting);
                if (!current.scheduleType) current.scheduleType = get('Schedule Type');
            }
        }
    }
    return sections;
};
