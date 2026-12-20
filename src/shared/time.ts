import { DayCode, DAY_CODES, Meeting } from './types';

const DAY_NAMES: Record<string, DayCode> = {
    mon: 'M', tue: 'T', wed: 'W', thu: 'R', fri: 'F', sat: 'S', sun: 'U',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Parses a clock time such as "10:05 am", "1:05 pm" or 24h "13:05".
 * @returns minutes since midnight, or null when the text is not a time (e.g. "TBA")
 */
export const parseClock = (text: string): number | null => {
    const m = text.trim().match(/^(\d{1,2}):(\d{2})\s*([ap]m)?$/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    const suffix = m[3]?.toLowerCase();
    if (suffix === 'pm' && h < 12) h += 12;
    if (suffix === 'am' && h === 12) h = 0;
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
};

/**
 * Parses a time range such as "08:35 - 09:55", "10:05 am - 11:25 am" or "08:35 to 09:55".
 * @returns [start, end] in minutes, or null for TBA / unparseable ranges
 */
export const parseTimeRange = (text: string): [number, number] | null => {
    const parts = text.split(/\s+(?:-|to)\s+|\s*-\s*/i);
    if (parts.length !== 2) return null;
    const a = parseClock(parts[0]);
    const b = parseClock(parts[1]);
    if (a === null || b === null) return null;
    return [a, b];
};

/**
 * Parses days written as "Mon Wed", "Mon Wed Fri" (search results) or "TR", "MWF" (Banner).
 */
export const parseDays = (text: string): DayCode[] => {
    const out = new Set<DayCode>();
    const words = text.trim().split(/[\s,]+/).filter(Boolean);
    for (const w of words) {
        const named = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*$/i.test(w) ? DAY_NAMES[w.slice(0, 3).toLowerCase()] : undefined;
        if (named) {
            out.add(named);
        } else if (/^[MTWRFSU]+$/.test(w)) {
            for (const ch of w) out.add(ch as DayCode);
        }
    }
    return DAY_CODES.filter((d) => out.has(d));
};

/** Parses "Jan 06, 2027" into "2027-01-06". */
export const parseCarletonDate = (text: string): string | null => {
    const m = text.trim().match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})$/);
    if (!m) return null;
    const mi = MONTHS.findIndex((x) => x.toLowerCase() === m[1].toLowerCase());
    if (mi < 0) return null;
    return `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
};

/** Index of a day code, Monday = 0. */
export const dayIndex = (d: DayCode) => DAY_CODES.indexOf(d);

/** Weekday code of an ISO date (computed in UTC so it is timezone independent). */
export const weekdayOf = (iso: string): DayCode => {
    const [y, m, d] = iso.split('-').map(Number);
    const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
    return DAY_CODES[(js + 6) % 7];
};

/** Adds days to an ISO date. */
export const addDays = (iso: string, n: number): string => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

/** Inclusive list of ISO dates between a and b. */
export const dateRange = (a: string, b: string): string[] => {
    const out: string[] = [];
    for (let d = a; d <= b; d = addDays(d, 1)) out.push(d);
    return out;
};

/** Formats minutes as "13:05". */
export const formatClock = (mins: number): string =>
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

/** Formats minutes as "1:05 PM". */
export const formatClock12 = (mins: number): string => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

const rangesOverlap = (a1: string | null, a2: string | null, b1: string | null, b2: string | null) => {
    // Unknown dates are treated as overlapping (conservative).
    if (!a1 || !a2 || !b1 || !b2) return true;
    return a1 <= b2 && b1 <= a2;
};

/**
 * True when two meetings occupy the same weekly slot at the same time during overlapping date ranges.
 * Online / unscheduled meetings never overlap.
 */
export const overlap = (a: Meeting, b: Meeting): boolean => {
    if (a.online || b.online) return false;
    if (a.start === null || a.end === null || b.start === null || b.end === null) return false;
    if (!a.days.some((d) => b.days.includes(d))) return false;
    if (!(a.start < b.end && b.start < a.end)) return false;
    return rangesOverlap(a.startDate, a.endDate, b.startDate, b.endDate);
};

/** Human readable "Tue Thu 10:05-11:25". */
export const describeMeeting = (m: Meeting): string => {
    const names: Record<DayCode, string> = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };
    if (m.start === null || m.end === null) return 'Unscheduled';
    return `${m.days.map((d) => names[d]).join(' ')} ${formatClock(m.start)}-${formatClock(m.end)}`;
};
