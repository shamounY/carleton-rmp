import { describe, expect, it } from 'vitest';
import { overlap, parseCarletonDate, parseClock, parseDays, parseTimeRange, weekdayOf, addDays } from '../src/shared/time';
import { Meeting } from '../src/shared/types';

const mtg = (days: string, s: number, e: number, a = '2027-01-06', b = '2027-04-09'): Meeting => ({
    days: parseDays(days), start: s, end: e, building: '', room: '', startDate: a, endDate: b, online: false,
});

describe('time parsing', () => {
    it('parses 12h and 24h clocks', () => {
        expect(parseClock('10:05 am')).toBe(605);
        expect(parseClock('1:05 pm')).toBe(13 * 60 + 5);
        expect(parseClock('12:15 am')).toBe(15);
        expect(parseClock('12:15 pm')).toBe(12 * 60 + 15);
        expect(parseClock('13:05')).toBe(785);
        expect(parseClock('TBA')).toBeNull();
    });
    it('parses time ranges in every Central format', () => {
        expect(parseTimeRange('08:35 - 09:55')).toEqual([515, 595]);
        expect(parseTimeRange('10:05 am - 11:25 am')).toEqual([605, 685]);
        expect(parseTimeRange('13:05 to 14:25')).toEqual([785, 865]);
        expect(parseTimeRange('TBA')).toBeNull();
        expect(parseTimeRange('')).toBeNull();
    });
    it('parses day lists', () => {
        expect(parseDays('Mon Wed')).toEqual(['M', 'W']);
        expect(parseDays('Tue Thu Fri')).toEqual(['T', 'R', 'F']);
        expect(parseDays('TR')).toEqual(['T', 'R']);
        expect(parseDays('MWF')).toEqual(['M', 'W', 'F']);
        expect(parseDays('')).toEqual([]);
    });
    it('parses dates and weekdays', () => {
        expect(parseCarletonDate('Jan 06, 2027')).toBe('2027-01-06');
        expect(weekdayOf('2026-12-11')).toBe('F');
        expect(weekdayOf('2027-01-06')).toBe('W');
        expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    });
});

describe('overlap', () => {
    it('detects overlapping slots on a shared day', () => {
        expect(overlap(mtg('Mon Wed', 600, 690), mtg('Wed', 680, 760))).toBe(true);
    });
    it('treats touching slots as non-overlapping', () => {
        expect(overlap(mtg('Mon', 600, 690), mtg('Mon', 690, 760))).toBe(false);
    });
    it('ignores different days and disjoint date ranges', () => {
        expect(overlap(mtg('Mon', 600, 690), mtg('Tue', 600, 690))).toBe(false);
        expect(overlap(mtg('Mon', 600, 690, '2027-01-06', '2027-02-24'), mtg('Mon', 600, 690, '2027-02-25', '2027-04-09'))).toBe(false);
    });
    it('never overlaps online meetings', () => {
        expect(overlap({ ...mtg('Mon', 600, 690), online: true }, mtg('Mon', 600, 690))).toBe(false);
    });
});

describe('termCodeFromWeek', () => {
    it('maps the Student Timetable week to a Carleton term code', async () => {
        const { termCodeFromWeek } = await import('../src/shared/academicDates');
        expect(termCodeFromWeek('Week of Oct 19, 2026 (216 of 240)')).toBe('202630');
        expect(termCodeFromWeek('Week of Jan 10, 2027')).toBe('202710');
        expect(termCodeFromWeek('Week of Jun 1, 2026')).toBe('202620');
        expect(termCodeFromWeek('no week here')).toBeNull();
    });
});
