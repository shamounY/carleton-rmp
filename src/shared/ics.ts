import { AcademicTerm } from './academicDates';
import { addDays, formatClock, weekdayOf } from './time';
import { findBuilding, buildingLink } from './buildings';
import { DayCode, DAY_CODES, Meeting, Section } from './types';

const TZID = 'America/Toronto';

const BYDAY: Record<DayCode, string> = { M: 'MO', T: 'TU', W: 'WE', R: 'TH', F: 'FR', S: 'SA', U: 'SU' };

/** Escapes TEXT values per RFC 5545 section 3.3.11. */
export const escapeText = (s: string): string =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Folds a content line to at most 75 octets per line (UTF-8 safe), continuation lines start with a space. */
export const foldLine = (line: string): string => {
    const enc = new TextEncoder();
    if (enc.encode(line).length <= 75) return line;
    const out: string[] = [];
    let cur = '';
    let curBytes = 0;
    let limit = 75;
    for (const ch of line) {
        const b = enc.encode(ch).length;
        if (curBytes + b > limit) {
            out.push(cur);
            cur = '';
            curBytes = 0;
            limit = 74; // the leading space counts as one octet
        }
        cur += ch;
        curBytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
};

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const compactDate = (iso: string) => iso.replace(/-/g, '');
const localStamp = (iso: string, mins: number) => `${compactDate(iso)}T${formatClock(mins).replace(':', '')}00`;

const VTIMEZONE = [
    'BEGIN:VTIMEZONE',
    `TZID:${TZID}`,
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:-0500',
    'TZOFFSETTO:-0400',
    'TZNAME:EDT',
    'DTSTART:19700308T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:-0400',
    'TZOFFSETTO:-0500',
    'TZNAME:EST',
    'DTSTART:19701101T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
];

export interface IcsOptions {
    term: string;
    academic?: AcademicTerm | null;
    /** Fixed timestamp for deterministic output (tests) */
    now?: Date;
    calendarName?: string;
}

export interface IcsResult {
    ics: string;
    eventCount: number;
    /** Human readable list of meetings that could not be exported (online / time TBA) */
    skipped: string[];
    /** True when no academic calendar exists for the term, so no breaks were excluded */
    noAcademicDates: boolean;
}

const firstOccurrence = (start: string, end: string, days: DayCode[]): string | null => {
    for (let d = start, i = 0; d <= end && i < 14; d = addDays(d, 1), i++) {
        if (days.includes(weekdayOf(d))) return d;
    }
    return null;
};

/** Dates in [start, end] that fall on one of `days`. */
const occurrenceDates = (start: string, end: string, days: DayCode[]): string[] => {
    const out: string[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) if (days.includes(weekdayOf(d))) out.push(d);
    return out;
};

const locationOf = (m: Meeting): string => [m.building, m.room].filter(Boolean).join(' ');

/** Builds the VEVENT lines for one meeting. */
export const meetingToEvent = (
    section: Section,
    meeting: Meeting,
    index: number,
    opts: IcsOptions,
    academic: AcademicTerm | null,
): string[] | null => {
    if (meeting.online || meeting.start === null || meeting.end === null || !meeting.days.length) return null;
    const startDate = meeting.startDate ?? academic?.start;
    const endDate = meeting.endDate ?? academic?.end;
    if (!startDate || !endDate) return null;
    const days = DAY_CODES.filter((d) => meeting.days.includes(d));
    const first = firstOccurrence(startDate, endDate, days);
    if (!first) return null;

    const lines: string[] = ['BEGIN:VEVENT'];
    lines.push(`UID:${opts.term}-${section.crn}-${index}@carleton-central-plus`);
    lines.push(`DTSTAMP:${stamp(opts.now ?? new Date())}`);
    lines.push(`DTSTART;TZID=${TZID}:${localStamp(first, meeting.start)}`);
    lines.push(`DTEND;TZID=${TZID}:${localStamp(first, meeting.end)}`);
    // UNTIL is UTC; (end date + 1) 04:59:59Z is after any class that day and before the next day's first class.
    lines.push(`RRULE:FREQ=WEEKLY;BYDAY=${days.map((d) => BYDAY[d]).join(',')};UNTIL=${compactDate(addDays(endDate, 1))}T045959Z`);

    if (academic) {
        // Days off: skip any no-class date that would host a class.
        const skipped = new Set<string>(academic.noClass.filter((d) => d >= startDate && d <= endDate && days.includes(weekdayOf(d))));
        // Monday-schedule days: the weekday's classes are replaced by Monday classes.
        // A meeting held on both Monday and that weekday already has a class at that time, so it is left alone.
        const rdates: string[] = [];
        for (const d of academic.mondaySchedule) {
            if (d < startDate || d > endDate || academic.noClass.includes(d)) continue;
            const hasWeekday = days.includes(weekdayOf(d));
            const hasMonday = days.includes('M');
            if (hasWeekday && !hasMonday) skipped.add(d);
            else if (hasMonday && !hasWeekday) rdates.push(d);
        }
        const ex = occurrenceDates(startDate, endDate, days).filter((d) => skipped.has(d));
        for (const d of ex) lines.push(`EXDATE;TZID=${TZID}:${localStamp(d, meeting.start)}`);
        for (const d of rdates) lines.push(`RDATE;TZID=${TZID}:${localStamp(d, meeting.start)}`);
    }

    const type = meeting.type && meeting.type !== 'Class' ? meeting.type : section.scheduleType;
    const code = `${section.subject} ${section.number} ${section.section}`;
    lines.push(`SUMMARY:${escapeText(type ? `${code} – ${type}` : code)}`);
    const loc = locationOf(meeting);
    if (loc) lines.push(`LOCATION:${escapeText(loc)}`);
    const instructors = meeting.instructors?.length ? meeting.instructors.join(', ') : section.instructor;
    const desc = [
        section.title,
        `CRN ${section.crn}`,
        instructors ? `Instructor: ${instructors}` : '',
    ].filter(Boolean).join('\n');
    lines.push(`DESCRIPTION:${escapeText(desc)}`);
    if (meeting.building && findBuilding(meeting.building)) lines.push(`URL:${buildingLink(meeting.building)}`);
    lines.push('END:VEVENT');
    return lines;
};

/** Converts sections into an iCalendar file (CRLF line endings, folded lines). */
export const sectionsToIcs = (sections: Section[], opts: IcsOptions): IcsResult => {
    const academic = opts.academic === undefined ? null : opts.academic;
    const body: string[] = [];
    const skipped: string[] = [];
    let count = 0;
    for (const s of sections) {
        s.meetings.forEach((m, i) => {
            const ev = meetingToEvent(s, m, i, opts, academic);
            if (ev) {
                body.push(...ev);
                count++;
            } else {
                skipped.push(`${s.subject} ${s.number} ${s.section} (${s.crn}): ${m.online ? 'online / no scheduled time' : 'no usable time'}`);
            }
        });
    }
    const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Carleton Central+//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        `X-WR-CALNAME:${escapeText(opts.calendarName ?? 'Carleton classes')}`,
        `X-WR-TIMEZONE:${TZID}`,
        ...VTIMEZONE,
        ...body,
        'END:VCALENDAR',
    ];
    return {
        ics: lines.map(foldLine).join('\r\n') + '\r\n',
        eventCount: count,
        skipped,
        noAcademicDates: !academic,
    };
};

/** Triggers a browser download of text content via Blob + <a download> (no `downloads` permission needed). */
export const downloadText = (filename: string, text: string, mime = 'text/calendar;charset=utf-8') => {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
};
