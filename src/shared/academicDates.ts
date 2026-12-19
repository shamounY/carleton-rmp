import { dateRange, parseCarletonDate } from './time';

/** Per-term calendar facts used when exporting to a calendar. */
export interface AcademicTerm {
    code: string;
    name: string;
    /** First and last day of classes (ISO) */
    start: string;
    end: string;
    /** Dates (ISO) with no classes: holidays, fall/winter break */
    noClass: string[];
    /** Dates (ISO) that follow a Monday schedule (classes meet as if it were Monday) */
    mondaySchedule: string[];
}

/**
 * Source: Carleton University Academic Year calendar, https://calendar.carleton.ca/academicyear/
 * (retrieved October 2026).
 *  - Fall 2026: term begins Sep 9; statutory holiday Oct 12; fall break Oct 26-30;
 *    term ends Dec 11 which "follows a Monday schedule".
 *  - Winter 2027: term begins Jan 6; winter break Feb 15-19 (Feb 15 is also a statutory holiday);
 *    statutory holiday Mar 26; term ends Apr 9 which "follows a Monday schedule".
 * The calendar lists no separate reading week.
 */
export const ACADEMIC_TERMS: Record<string, AcademicTerm> = {
    '202630': {
        code: '202630',
        name: 'Fall 2026',
        start: '2026-09-09',
        end: '2026-12-11',
        noClass: ['2026-10-12', ...dateRange('2026-10-26', '2026-10-30')],
        mondaySchedule: ['2026-12-11'],
    },
    '202710': {
        code: '202710',
        name: 'Winter 2027',
        start: '2027-01-06',
        end: '2027-04-09',
        noClass: [...dateRange('2027-02-15', '2027-02-19'), '2027-03-26'],
        mondaySchedule: ['2027-04-09'],
    },
};

/** Looks up the academic calendar for a term code, or null when we have no data for it. */
export const getAcademicTerm = (code: string | undefined | null): AcademicTerm | null =>
    (code && ACADEMIC_TERMS[code]) || null;

/** Infers a Banner term code ("202630") from text such as "Fall 2026 (September-December)". */
export const termCodeFromName = (text: string): string | null => {
    const m = text.match(/(Fall|Winter|Summer)\s+(\d{4})/i);
    if (!m) return null;
    const year = parseInt(m[2], 10);
    const season = m[1].toLowerCase();
    if (season === 'fall') return `${year}30`;
    if (season === 'winter') return `${year}10`;
    return `${year}20`;
};

/**
 * The Student Timetable only says "Week of Oct 19, 2026". Carleton term codes follow the month:
 * Jan-Apr = YYYY10 (Winter), May-Aug = YYYY20 (Summer), Sep-Dec = YYYY30 (Fall).
 */
export const termCodeFromWeek = (text: string): string | null => {
    const iso = parseCarletonDate(text.match(/Week of\s+([A-Z][a-z]{2,8}\.? \d{1,2}, \d{4})/)?.[1] ?? '');
    if (!iso) return null;
    const month = parseInt(iso.slice(5, 7), 10);
    return `${iso.slice(0, 4)}${month <= 4 ? '10' : month <= 8 ? '20' : '30'}`;
};
