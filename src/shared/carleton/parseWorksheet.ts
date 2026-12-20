import { DayCode, Meeting, Section } from '../types';
import { parseDays, parseTimeRange } from '../time';

export interface WorksheetData {
    termCode: string;
    termName: string;
    worksheetName: string;
    sections: Section[];
    /** True when the worksheet table (CRN + Meeting Time headers) was found, even if it has no rows. */
    found: boolean;
    warnings: Record<string, string>;
}

const norm = (s: string | null | undefined) => (s ?? '').replace(/[\s ]+/g, ' ').trim();

/**
 * Parses "Wed 13:05 to 14:25" / "Wed Fri 10:05 to 11:25" / "Unscheduled". Lines are separated by <br>.
 * The worksheet shows no building or dates, so those stay empty.
 */
export const parseWorksheetMeetings = (cell: Element): Meeting[] => {
    const clone = cell.cloneNode(true) as Element;
    clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    const meetings: Meeting[] = [];
    for (const raw of (clone.textContent ?? '').split('\n')) {
        const line = norm(raw);
        if (!line) continue;
        const m = line.match(/^([A-Za-z ]+?)\s+(\d{1,2}:\d{2}\s+to\s+\d{1,2}:\d{2})$/);
        const range = m ? parseTimeRange(m[2]) : null;
        const days: DayCode[] = m ? parseDays(m[1]) : [];
        meetings.push({
            days,
            start: range ? range[0] : null,
            end: range ? range[1] : null,
            building: '',
            room: '',
            startDate: null,
            endDate: null,
            online: !range,
        });
    }
    return meetings;
};

/**
 * Parses the worksheet page (`bwysched.p_list_sections_chk` / `p_time_table_update`):
 * the table with columns Remove | Status | CRN | Course | Title | Meeting Time | Credits | Warnings.
 */
export const parseWorksheet = (doc: Document): WorksheetData => {
    const text = norm(doc.body?.textContent);
    const termName = text.match(/Registration Term:\s*((?:Fall|Winter|Summer)\s+\d{4})/)?.[1] ?? '';
    const worksheetName = text.match(/Current Worksheet:\s*(.*?)\s*(?:Save As|$)/)?.[1] ?? '';
    const termCode = doc.querySelector<HTMLInputElement>('input[name="term_code"]')?.value ?? '';

    const sections: Section[] = [];
    const warnings: Record<string, string> = {};
    let found = false;
    for (const table of Array.from(doc.querySelectorAll('table'))) {
        const header = Array.from(table.rows).find((r) => {
            const t = Array.from(r.cells).map((c) => norm(c.textContent));
            return t.includes('CRN') && t.includes('Meeting Time');
        });
        if (!header || table.querySelector('table')) continue;
        found = true;
        const names = Array.from(header.cells).map((c) => norm(c.textContent));
        const col = (n: string) => names.indexOf(n);
        for (const row of Array.from(table.rows)) {
            if (row === header || row.cells.length < names.length) continue;
            const crn = norm(row.cells[col('CRN')].textContent);
            if (!/^\d{5}$/.test(crn)) continue;
            const course = norm(row.cells[col('Course')].textContent).match(/^([A-Z]{3,4})\s+(\d{4}[A-Z]?)\s+(\S+)$/);
            sections.push({
                crn,
                subject: course?.[1] ?? '',
                number: course?.[2] ?? '',
                section: course?.[3] ?? '',
                title: norm(row.cells[col('Title')].textContent),
                credits: parseFloat(norm(row.cells[col('Credits')].textContent)) || 0,
                scheduleType: '',
                status: norm(row.cells[col('Status')].textContent),
                instructor: '',
                meetings: parseWorksheetMeetings(row.cells[col('Meeting Time')]),
                requirements: [],
            });
            const w = norm(row.cells[col('Warnings')]?.textContent);
            if (w) warnings[crn] = w;
        }
    }
    return { termCode, termName, worksheetName, sections, found, warnings };
};
