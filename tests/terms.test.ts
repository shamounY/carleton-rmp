import { describe, expect, it, vi } from 'vitest';
import { defaultTerm, fallbackTerms, isTermCode, nextTermCode, termEnded, termName } from '../src/shared/academicDates';
import { parseTermOptions } from '../src/shared/carleton/session';
import { CentralClient } from '../src/shared/carleton/fetchSections';
import { getCentralTerms, removeValue, setCentralTerms, CENTRAL_TERMS_KEY } from '../src/shared/storage';
import { termOptions } from '../src/planner/terms';

const day = (iso: string) => new Date(`${iso}T12:00:00`);

/** The logged-in "Select Term" page, trimmed (option text as Central shows it, Dec 2026). */
const TERM_PAGE = `<form action="bwysched.p_select_term_update" method="post">
<input type="hidden" name="wsea_code" value="INT"><input type="hidden" name="session_id" value="S">
<select name="term_code"><option value="202630" selected>Fall 2026 (September-December)</option><option value="202710">Winter 2027 (January-April)</option></select>
<select name="ws_numb"><option value="1316608">fall_2026</option><option value="" selected>NEW worksheet</option></select>
<input type="submit" name="search_selected" value="Search"></form>`;

const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('term codes', () => {
    it('recognises Banner term codes', () => {
        expect(['202610', '202720', '202730'].every(isTermCode)).toBe(true);
        expect(['202740', '20271', 'Fall 2026', '', undefined].some(isTermCode)).toBe(false);
    });
    it('names terms from their code', () => {
        expect(termName('202630')).toBe('Fall 2026');
        expect(termName('202710')).toBe('Winter 2027');
        expect(termName('202720')).toBe('Summer 2027');
    });
    it('steps to the next term across years', () => {
        expect(nextTermCode('202710')).toBe('202720');
        expect(nextTermCode('202720')).toBe('202730');
        expect(nextTermCode('202730')).toBe('202810');
    });
});

describe('termEnded', () => {
    it('uses the last day of classes when the academic calendar is known', () => {
        expect(termEnded('202630', day('2026-12-11'))).toBe(false);
        expect(termEnded('202630', day('2026-12-12'))).toBe(true);
    });
    it('falls back to the end of the season', () => {
        expect(termEnded('202720', day('2027-08-31'))).toBe(false);
        expect(termEnded('202720', day('2027-09-01'))).toBe(true);
    });
});

describe('fallbackTerms', () => {
    it('offers the current season and the next one', () => {
        expect(fallbackTerms(day('2026-12-19'))).toEqual(['202630', '202710']);
        expect(fallbackTerms(day('2027-05-01'))).toEqual(['202720', '202730']);
        expect(fallbackTerms(day('2027-09-01'))).toEqual(['202730', '202810']);
    });
});

describe('defaultTerm', () => {
    it('skips terms that have ended', () => {
        expect(defaultTerm(['202630', '202710'], day('2026-12-19'))).toBe('202710');
        expect(defaultTerm(['202630', '202710'], day('2026-10-01'))).toBe('202630');
    });
    it('picks a newly opened term over ended ones', () => {
        expect(defaultTerm(['202720', '202710'], day('2027-05-02'))).toBe('202720');
    });
    it('falls back to the latest term when all have ended', () => {
        expect(defaultTerm(['202630', '202710'], day('2027-06-01'))).toBe('202710');
    });
});

describe('termOptions', () => {
    it('adds a selected term Central does not list, sorted', () => {
        expect(termOptions(['202710', '202630'], '202720')).toEqual(['202630', '202710', '202720']);
        expect(termOptions(['202630', '202710'], '202710')).toEqual(['202630', '202710']);
        expect(termOptions(['202630'], 'junk')).toEqual(['202630']);
    });
});

describe('parseTermOptions', () => {
    it("reads the term picker's codes and ignores other selects", () => {
        expect(parseTermOptions(doc(TERM_PAGE))).toEqual(['202630', '202710']);
    });
    it('drops placeholder options and returns [] without a picker', () => {
        expect(parseTermOptions(doc('<select name="term_code"><option value="">Select</option><option value="202720">Summer</option></select>'))).toEqual(['202720']);
        expect(parseTermOptions(doc('<p>no form</p>'))).toEqual([]);
    });
});

describe('Central term list', () => {
    it('is stored, ignoring empty lists', async () => {
        await removeValue(CENTRAL_TERMS_KEY);
        await setCentralTerms([]);
        expect(await getCentralTerms()).toBeNull();
        await setCentralTerms(['202630', '202710'], 5);
        await setCentralTerms(['202630', '202710'], 9);
        expect(await getCentralTerms()).toEqual({ codes: ['202630', '202710'], at: 5 });
    });

    it('is learned from the term page a course search already loads, without extra requests', async () => {
        await removeValue(CENTRAL_TERMS_KEY);
        const searchPage = '<form action="bwysched.p_course_search" method="post"><input type="hidden" name="term_code" value="202720"><input type="hidden" name="sel_subj" value="dummy"></form>';
        const page = TERM_PAGE.replace('<option value="202710">', '<option value="202720">Summer 2027 (May-August)</option><option value="202710">');
        const urls: string[] = [];
        const impl = vi.fn(async (url: string) => {
            urls.push(url);
            const html = url.includes('p_select_term_s') ? page : url.includes('p_select_term_update') ? searchPage : '<html></html>';
            return new Response(html, { status: 200 });
        });
        await new CentralClient(impl as never, 'https://x/prod/').fetchSections('202720', { subject: 'COMP', number: '1001' });
        expect(urls).toHaveLength(3);
        expect((await getCentralTerms())?.codes).toEqual(['202630', '202710', '202720']);
    });
});
