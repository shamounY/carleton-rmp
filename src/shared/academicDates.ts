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

/** True for a Banner term code: year + 10 (Winter), 20 (Summer) or 30 (Fall), e.g. "202720". */
export const isTermCode = (code: unknown): code is string => typeof code === 'string' && /^\d{4}(10|20|30)$/.test(code);

const SEASONS: Record<string, { name: string; lastDay: string }> = {
    '10': { name: 'Winter', lastDay: '04-30' },
    '20': { name: 'Summer', lastDay: '08-31' },
    '30': { name: 'Fall', lastDay: '12-31' },
};

/** Display name of a term code: "202720" -> "Summer 2027". */
export const termName = (code: string): string =>
    isTermCode(code) ? `${SEASONS[code.slice(4)].name} ${code.slice(0, 4)}` : code;

/** Local calendar date as ISO (YYYY-MM-DD). */
export const isoDate = (d: Date): string =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Last day of a term: its last day of classes when known, otherwise the last day of its season. */
const termLastDay = (code: string): string => getAcademicTerm(code)?.end ?? `${code.slice(0, 4)}-${SEASONS[code.slice(4)].lastDay}`;

/** True once the term is over (after its last day of classes, or after its season when we have no dates). */
export const termEnded = (code: string, today: Date = new Date()): boolean => isoDate(today) > termLastDay(code);

/** The term after `code`: Winter -> Summer -> Fall -> next Winter. */
export const nextTermCode = (code: string): string => {
    const year = parseInt(code.slice(0, 4), 10);
    const season = code.slice(4);
    return season === '10' ? `${year}20` : season === '20' ? `${year}30` : `${year + 1}10`;
};

/** The term whose season contains `today` (Jan-Apr Winter, May-Aug Summer, Sep-Dec Fall). */
export const termCodeOn = (today: Date): string => {
    const m = today.getMonth() + 1;
    return `${today.getFullYear()}${m <= 4 ? '10' : m <= 8 ? '20' : '30'}`;
};

/**
 * Terms to offer before Carleton Central's own list has been seen: the current season's term and the next one,
 * which is what Central lists during registration (e.g. Fall 2026 + Winter 2027 in December).
 */
export const fallbackTerms = (today: Date = new Date()): string[] => {
    const current = termCodeOn(today);
    return [current, nextTermCode(current)];
};

/** The term the planner opens on: the first one that has not ended, else the latest. */
export const defaultTerm = (codes: string[], today: Date = new Date()): string => {
    const sorted = [...codes].sort();
    return sorted.find((c) => !termEnded(c, today)) ?? sorted[sorted.length - 1];
};
