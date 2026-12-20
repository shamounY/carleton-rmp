import { describe, expect, it } from 'vitest';
import { loadFixture } from './helpers';
import { parseCourseDetails } from '../src/shared/carleton/parseCourseDetails';
import { parseWorksheet } from '../src/shared/carleton/parseWorksheet';
import { parseDetailSchedule, splitWhere } from '../src/shared/carleton/parseDetailSchedule';

describe('parseCourseDetails', () => {
    const d = parseCourseDetails(loadFixture('course-details.html'));
    it('extracts description, prerequisites and precludes', () => {
        expect(d.crn).toBe('11068');
        expect(d.longTitle).toBe('Software Engineering');
        expect(d.description).toContain('Introduction to software design');
        expect(d.description).not.toContain('Precludes');
        expect(d.prerequisites).toBe('COMP 1406 or COMP 1006 with a minimum grade of C-.');
        expect(d.precludes).toMatch(/^Precludes additional credit for ECOR 2004/);
    });
    it('collects restrictions and skips {None}', () => {
        expect(d.restrictions.join('|')).toContain('Computer Science (Include)');
        expect(d.restrictions.join('|')).toContain('Software Engineering (Include)');
        expect(d.restrictions.join('|')).not.toContain('{None}');
    });
});

describe('parseWorksheet', () => {
    const w = parseWorksheet(loadFixture('worksheet.html'));
    it('reads term, worksheet name and rows', () => {
        expect(w.termName).toBe('Fall 2026');
        expect(w.termCode).toBe('202630');
        expect(w.worksheetName).toBe('fall_2026 NEW worksheet');
        expect(w.sections.map((s) => s.crn)).toEqual(['31139', '31152', '33847', '34401', '34403']);
    });
    it('reports whether the worksheet table was found', () => {
        expect(w.found).toBe(true);
        const empty = new DOMParser().parseFromString('<html><body><p>nothing</p></body></html>', 'text/html');
        expect(parseWorksheet(empty).found).toBe(false);
    });
    it('does not mistake a search results page for a worksheet', () => {
        // The search content script uses this to skip the filter bar on worksheet pages.
        expect(parseWorksheet(loadFixture('search-results.html')).found).toBe(false);
    });
    it('parses meeting-time variants', () => {
        const [a, b, c, d] = w.sections;
        expect(a.meetings.map((m) => m.days.join(''))).toEqual(['W', 'F']);
        expect(a.meetings[0]).toMatchObject({ start: 785, end: 865 });
        expect(b.meetings[0].days).toEqual(['W', 'F']);
        expect(c.meetings[0].online).toBe(true);
        expect(d.meetings[0].days).toEqual(['T', 'R']);
    });
    it('keeps status, section and warnings', () => {
        expect(w.sections[4]).toMatchObject({ subject: 'STAT', number: '3507', section: 'A2', status: 'Already Registered', credits: 0 });
        expect(w.warnings['34403']).toMatch(/Time conflict/);
    });
});

describe('parseDetailSchedule', () => {
    const sections = parseDetailSchedule(loadFixture('detail-schedule.html'));
    it('parses course tables and meeting tables', () => {
        expect(sections).toHaveLength(5);
        const ai = sections[0];
        expect(ai).toMatchObject({ crn: '31139', subject: 'COMP', number: '3106', section: 'A', title: 'Introduction to Artificial Intelligence', credits: 0.5, term: '202630' });
        expect(ai.instructor).toBe('Pat Example');
        expect(ai.meetings).toHaveLength(2);
        expect(ai.meetings[0]).toMatchObject({
            days: ['W'], start: 13 * 60 + 5, end: 14 * 60 + 25, building: 'Azrieli Theatre', room: '102',
            startDate: '2026-09-09', endDate: '2026-12-11', online: false,
        });
        expect(ai.scheduleType).toBe('Lecture');
    });
    it('parses compact day codes, online meetings and TBA instructors', () => {
        expect(sections[1].meetings[0].days).toEqual(['W', 'F']);
        expect(sections[2].meetings[0]).toMatchObject({ online: true, start: null });
        expect(sections[4].meetings[0].instructors).toEqual([]);
        expect(sections[4].scheduleType).toBe('Laboratory');
    });
    it('splits building and room', () => {
        expect(splitWhere('Mackenzie Building 3380')).toEqual({ building: 'Mackenzie Building', room: '3380', online: false });
        expect(splitWhere('ON LINE').online).toBe(true);
    });
});
