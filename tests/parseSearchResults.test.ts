import { describe, expect, it } from 'vitest';
import { loadFixture } from './helpers';
import { parseRequirements, parseSearchResults, parseMeetingLine, findColumns } from '../src/shared/carleton/parseSearchResults';

describe('parseSearchResults (logged-in markup)', () => {
    const doc = loadFixture('search-results.html');
    const groups = parseSearchResults(doc);

    it('finds every section group', () => {
        expect(groups.map((g) => g.section.crn)).toEqual([
            '11068', '11069', '11070', '11071', '11072', '11080', '11081', '11082', '11083', '11090', '11091',
        ]);
    });
    it('maps columns by header text', () => {
        const cols = findColumns(doc);
        expect(cols.instructor).toBe(11);
        expect(cols.schedule).toBe(7);
    });
    it('parses a lecture with its meeting and links', () => {
        const s = groups[0].section;
        expect(s).toMatchObject({
            subject: 'COMP', number: '2404', section: 'A', title: 'Software Engineering', credits: 0.5,
            scheduleType: 'Lecture', status: 'Open', instructor: 'Jane Doe',
        });
        expect(s.meetings).toHaveLength(1);
        expect(s.meetings[0]).toMatchObject({
            days: ['M', 'W'], start: 605, end: 685, building: 'Mackenzie Building', room: '4499',
            startDate: '2027-01-06', endDate: '2027-04-09', online: false,
        });
        expect(s.requirements).toEqual([{ options: [
            { subject: 'COMP', number: '2404', section: 'A1' }, { subject: 'COMP', number: '2404', section: 'A2' },
        ] }]);
        expect(s.info).toContain('IN-PERSON');
    });
    it('keeps row groups together (main, meeting, also-register, info, spacer)', () => {
        expect(groups[0].rows).toHaveLength(5);
        expect(groups[0].instructorCell?.textContent?.trim()).toBe('Jane Doe');
        expect(groups[0].checkbox?.value).toBe('11068');
    });
    it('handles full sections without a checkbox and empty instructors', () => {
        expect(groups[2].section.status).toBe('Full, No Waitlist');
        expect(groups[2].checkbox).toBeNull();
        expect(groups[7].section.instructor).toBe('');
    });
    it('handles online and TBA meetings', () => {
        const online = groups[9].section.meetings[0];
        expect(online.online).toBe(true);
        expect(online.building).toBe('Online');
        const tba = groups[10].section.meetings[0];
        expect(tba.online).toBe(true);
        expect(tba.start).toBeNull();
    });
});

describe('parseRequirements', () => {
    it('parses single and alternative sections', () => {
        expect(parseRequirements('Also Register in: CHEM 2501 A')).toEqual([{ options: [{ subject: 'CHEM', number: '2501', section: 'A' }] }]);
        expect(parseRequirements('Also Register in: COMP 3000 B1 or B2 or B3')[0].options.map((o) => o.section)).toEqual(['B1', 'B2', 'B3']);
    });
    it('parses AND groups and inherits the course', () => {
        const r = parseRequirements('Also Register in: CHEM 1002 ATU and CHEM 1002 A1 or A2 or A3');
        expect(r).toHaveLength(2);
        expect(r[0].options).toEqual([{ subject: 'CHEM', number: '1002', section: 'ATU' }]);
        expect(r[1].options.map((o) => o.section)).toEqual(['A1', 'A2', 'A3']);
    });
    it('returns nothing for empty text', () => {
        expect(parseRequirements('')).toEqual([]);
    });
});

describe('parseMeetingLine', () => {
    it('parses empty building and room', () => {
        const m = parseMeetingLine('Meeting Date: Jan 06, 2027 to Apr 09, 2027 Days: Thu Time: 15:35 - 16:25 Building: Room:');
        expect(m).toMatchObject({ days: ['R'], start: 935, end: 985, building: '', room: '', online: false });
    });
    it('returns null for other text', () => {
        expect(parseMeetingLine('Section Information: x')).toBeNull();
    });
});

describe('online scheduled meetings', () => {
    it('keeps the set time of a live online class so it appears on the grid', () => {
        const m = parseMeetingLine('Meeting Date: Jan 06, 2027 to Apr 09, 2027 Days: Fri Time: 08:35 - 11:25 Building: ON Room: LINE');
        expect(m).toMatchObject({ days: ['F'], start: 515, end: 685, building: 'Online', room: '', online: false });
    });
});
