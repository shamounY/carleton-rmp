import { describe, expect, it } from 'vitest';
import { loadFixture } from './helpers';
import { escapeText, foldLine, sectionsToIcs } from '../src/shared/ics';
import { parseDetailSchedule } from '../src/shared/carleton/parseDetailSchedule';
import { getAcademicTerm } from '../src/shared/academicDates';
import { Section } from '../src/shared/types';

const now = new Date('2026-10-25T12:00:00Z');
const fall = parseDetailSchedule(loadFixture('detail-schedule.html'));
const unfold = (s: string) => s.replace(/\r\n /g, '');

describe('ICS generation', () => {
    const res = sectionsToIcs(fall, { term: '202630', academic: getAcademicTerm('202630'), now });
    const text = unfold(res.ics);

    it('exports timed meetings and skips online ones', () => {
        expect(res.eventCount).toBe(5);
        expect(res.skipped).toHaveLength(1);
        expect(res.skipped[0]).toContain('PHYS 1901 T');
    });
    it('uses CRLF, a VTIMEZONE and stable UIDs', () => {
        expect(res.ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
        expect(res.ics).not.toMatch(/[^\r]\n/);
        expect(text).toContain('BEGIN:VTIMEZONE\r\nTZID:America/Toronto');
        expect(text).toContain('UID:202630-31139-0@carleton-central-plus');
    });
    it('anchors DTSTART on the first matching weekday with an RRULE', () => {
        // STAT 3507 A meets Tue/Thu from Wed Sep 9, so the first class is Thu Sep 10.
        const ev = text.split('BEGIN:VEVENT').find((e) => e.includes('UID:202630-34401-0'))!;
        expect(ev).toContain('DTSTART;TZID=America/Toronto:20260910T100500');
        expect(ev).toContain('DTEND;TZID=America/Toronto:20260910T112500');
        expect(ev).toContain('RRULE:FREQ=WEEKLY;BYDAY=TU,TH;UNTIL=20261212T045959Z');
        expect(ev).toContain('SUMMARY:STAT 3507 A – Lecture');
        expect(ev).toContain('LOCATION:Mackenzie Building 3380');
        expect(ev).toContain('URL:https://carleton.ca/campus/buildings/mackenzie-engineering-building/');
    });
    it('excludes holidays and fall break dates', () => {
        const ev = text.split('BEGIN:VEVENT').find((e) => e.includes('UID:202630-34401-0'))!;
        // Tue Oct 27 and Thu Oct 29 are in fall break; Tue Oct 13 follows Thanksgiving week but Oct 12 is a Monday.
        expect(ev).toContain('EXDATE;TZID=America/Toronto:20261027T100500');
        expect(ev).toContain('EXDATE;TZID=America/Toronto:20261029T100500');
        const mw = text.split('BEGIN:VEVENT').find((e) => e.includes('UID:202630-31152-0'))!;
        expect(mw).toContain('EXDATE;TZID=America/Toronto:20261028T100500');
        expect(mw).not.toContain('20261012');
    });
    it('swaps in Monday classes on the Monday-schedule day (Dec 11)', () => {
        const friday = text.split('BEGIN:VEVENT').find((e) => e.includes('UID:202630-31139-1'))!; // Fri only
        expect(friday).toContain('EXDATE;TZID=America/Toronto:20261211T130500');
        const wedFri = text.split('BEGIN:VEVENT').find((e) => e.includes('UID:202630-31152-0'))!; // Wed Fri
        expect(wedFri).toContain('EXDATE;TZID=America/Toronto:20261211T100500');
    });
    it('adds RDATE for Monday meetings and not for Mon+Fri meetings', () => {
        const mon: Section = {
            ...fall[0], crn: '1', meetings: [{ ...fall[0].meetings[0], days: ['M'] }],
        };
        const monFri: Section = {
            ...fall[0], crn: '2', meetings: [{ ...fall[0].meetings[0], days: ['M', 'F'] }],
        };
        const r = unfold(sectionsToIcs([mon, monFri], { term: '202630', academic: getAcademicTerm('202630'), now }).ics);
        const [, e1, e2] = r.split('BEGIN:VEVENT');
        expect(e1).toContain('RDATE;TZID=America/Toronto:20261211T130500');
        expect(e2).not.toContain('RDATE');
        expect(e2).not.toContain('EXDATE;TZID=America/Toronto:20261211');
    });
    it('exports without exclusions and flags it when the term is unknown', () => {
        const r = sectionsToIcs(fall, { term: '209999', academic: getAcademicTerm('209999'), now });
        expect(r.noAcademicDates).toBe(true);
        expect(r.ics).not.toContain('EXDATE');
    });
    it('matches the snapshot', () => {
        expect(res.ics).toMatchSnapshot();
    });
});

describe('ICS text helpers', () => {
    it('escapes special characters', () => {
        expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
    });
    it('escapes semicolons in DESCRIPTION', () => {
        const r = sectionsToIcs([{ ...fall[0], title: 'Intro; Part 1' }], { term: '202630', academic: getAcademicTerm('202630'), now });
        expect(unfold(r.ics)).toMatch(/DESCRIPTION:Intro\\; Part 1/);
    });
    it('folds lines to at most 75 octets, counting UTF-8 bytes', () => {
        const long = 'DESCRIPTION:' + 'é'.repeat(100);
        const folded = foldLine(long);
        for (const line of folded.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
        expect(folded.replace(/\r\n /g, '')).toBe(long);
    });
    it('leaves short lines alone', () => {
        expect(foldLine('SUMMARY:x')).toBe('SUMMARY:x');
    });
});
