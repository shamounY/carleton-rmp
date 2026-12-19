import { describe, expect, it, vi } from 'vitest';
import {
    buildAddToWorksheetBody, buildCourseSearchBody, buildTermSelectBody, formEntries, looksLoggedOut, readFormContext, NotLoggedInError,
} from '../src/shared/carleton/session';
import { CentralClient } from '../src/shared/carleton/fetchSections';
import { parseDetailSchedule } from '../src/shared/carleton/parseDetailSchedule';
import { findBuilding, buildingLink, walkMinutes } from '../src/shared/buildings';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const searchForm = [
    ['wsea_code', 'INT'], ['term_code', '202710'], ['session_id', 'S'], ['ws_numb', ''],
    ['sel_aud', 'dummy'], ['sel_subj', 'dummy'], ['sel_subj', ''], ['sel_levl', ''], ['sel_number', ''], ['sel_day', 'dummy'], ['sel_day', 'm'],
] as [string, string][];

describe('POST body builders', () => {
    it('inserts the subject right after the dummy entry and fills the course number', () => {
        const body = buildCourseSearchBody(searchForm, 'COMP', '2404').toString();
        const params = [...new URLSearchParams(body).entries()];
        const idx = params.findIndex(([k, v]) => k === 'sel_subj' && v === 'dummy');
        expect(params[idx + 1]).toEqual(['sel_subj', 'COMP']);
        expect(params.filter(([k]) => k === 'sel_subj')).toHaveLength(2);
        expect(params.at(-1)).toEqual(['sel_number', '2404']);
        expect(params.filter(([k]) => k === 'sel_number')).toHaveLength(1);
    });
    it('builds the term select body', () => {
        const p = buildTermSelectBody([['wsea_code', 'INT'], ['term_code', '202630'], ['session_id', 'S']], '202710');
        expect(p.get('term_code')).toBe('202710');
        expect(p.getAll('term_code')).toHaveLength(1);
        expect(p.get('search_selected')).toBe('Search');
    });
    it('builds the add-to-worksheet body with only valid CRNs and a trailing dummy', () => {
        const ctx = { wsea_code: 'INT', term_code: '202710', session_id: 'S', ws_numb: '' };
        const p = buildAddToWorksheetBody(ctx, ['11068', 'bad', '11069']);
        expect(p.getAll('select_action')).toEqual(['11068', '11069', 'dummy']);
        expect(p.get('term_code')).toBe('202710');
        expect(p.has('register_selected')).toBe(false);
        expect([...p.keys()].some((k) => /regist|drop|remove/i.test(k))).toBe(false);
    });
    it('reads form context and entries from a document', () => {
        const html = readFileSync(resolve(__dirname, 'fixtures/search-results.html'), 'utf8');
        const doc = new DOMParser().parseFromString(html, 'text/html');
        expect(readFormContext(doc)).toEqual({ wsea_code: 'INT', term_code: '202710', session_id: 'TESTSESSION', ws_numb: '' });
        const entries = formEntries(doc.forms[0]);
        expect(entries.find(([k]) => k === 'session_id')).toBeTruthy();
        expect(entries.some(([k, v]) => k === 'select_action' && v === 'dummy')).toBe(true);
    });
    it('detects logged-out responses', () => {
        expect(looksLoggedOut('<script>alert("Session timeout occurred")</script>')).toBe(true);
        expect(looksLoggedOut('<html><title>Search Results</title></html>')).toBe(false);
    });
});

describe('CentralClient', () => {
    const resp = (html: string) => ({ ok: true, status: 200, text: async () => html }) as Response;
    const termPage = '<form action="bwysched.p_select_term_update" method="post"><input type="hidden" name="wsea_code" value="INT"><input type="hidden" name="session_id" value="S"><select name="term_code"><option value="202630">F</option></select><input type="submit" name="search_selected" value="Search"></form>';
    const searchPage = '<form action="bwysched.p_course_search" method="post"><input type="hidden" name="term_code" value="202710"><input type="hidden" name="sel_subj" value="dummy"><input name="sel_number" value=""></form>';
    const results = readFileSync(resolve(__dirname, 'fixtures/search-results.html'), 'utf8');

    it('runs term select, search and parses sections', async () => {
        const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
            if (url.includes('p_select_term_s')) return resp(termPage);
            if (url.includes('p_select_term_update')) return resp(searchPage);
            if (url.includes('p_course_search')) {
                expect(String(init?.body)).toContain('sel_subj=dummy&sel_subj=COMP');
                return resp(results);
            }
            throw new Error(url);
        });
        const client = new CentralClient(fetchMock as never, 'https://x/prod/');
        const sections = await client.fetchSections('202710', { subject: 'COMP', number: '2404' });
        expect(sections.length).toBeGreaterThan(5);
        expect(sections[0].term).toBe('202710');
        await client.fetchSections('202710', { subject: 'COMP', number: '2404' });
        expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('p_select_term_s'))).toHaveLength(1); // form cached
    });
    it('throws NotLoggedInError on a session timeout', async () => {
        const client = new CentralClient((async () => resp('<script>alert("Session timeout occurred")</script>')) as never);
        await expect(client.fetchSections('202710', { subject: 'COMP', number: '2404' })).rejects.toThrow(/Not logged in/);
    });

    describe('fetchDetailSchedule', () => {
        const mk = (html: string, extra: Record<string, unknown> = {}) =>
            new CentralClient((async () => ({ ok: true, status: 200, text: async () => html, ...extra }) as unknown as Response) as never, 'https://central.carleton.ca/prod/');
        it('rejects when redirected to another host', async () => {
            const c = mk('<html></html>', { redirected: true, url: 'https://login.carleton.ca/idp/x' });
            await expect(c.fetchDetailSchedule('202630')).rejects.toBeInstanceOf(NotLoggedInError);
        });
        it('rejects when the final path is a login page', async () => {
            const c = mk('<html></html>', { url: 'https://central.carleton.ca/prod/twbkwbis.P_WWWLogin' });
            await expect(c.fetchDetailSchedule('202630')).rejects.toBeInstanceOf(NotLoggedInError);
        });
        it('rejects a long unrecognised page instead of returning []', async () => {
            const c = mk(`<html><body><p>${'x'.repeat(2500)}</p></body></html>`);
            await expect(c.fetchDetailSchedule('202630')).rejects.toThrow(/Unexpected response/);
        });
        it('resolves [] for a genuine not-registered page', async () => {
            const c = mk('<div class="pagebodydiv"><span class="infotext">You are not currently registered for the term.</span></div>');
            await expect(c.fetchDetailSchedule('202630')).resolves.toEqual([]);
        });
        it('still parses the detail schedule fixture', async () => {
            const html = readFileSync(resolve(__dirname, 'fixtures/detail-schedule.html'), 'utf8');
            const got = await mk(html).fetchDetailSchedule('202630');
            const expected = parseDetailSchedule(new DOMParser().parseFromString(html, 'text/html'));
            expect(got.length).toBeGreaterThan(0);
            expect(got.map((s) => ({ ...s, term: undefined }))).toEqual(expected.map((s) => ({ ...s, term: undefined })));
        });
    });
});

describe('buildings', () => {
    it('finds buildings by Central name and alias', () => {
        expect(findBuilding('Mackenzie Building')?.code).toBe('ME');
        expect(findBuilding("St. Patrick's Building")?.code).toBe('SP');
        expect(findBuilding('Nideyinan')?.name).toBe('Nideyinàn');
        expect(findBuilding('Nowhere Hall')).toBeNull();
    });
    it('builds map links and walk times', () => {
        expect(buildingLink('Richcraft Hall')).toBe('https://carleton.ca/campus/buildings/richcraft-hall/');
        expect(buildingLink('Nowhere Hall')).toContain('google.com/maps/search/');
        expect(walkMinutes('Mackenzie Building', 'Mackenzie Building')).toBeNull();
        expect(walkMinutes('Mackenzie Building', "St. Patrick's Building")).toBeGreaterThan(3);
        expect(walkMinutes('Mackenzie Building', 'Unknown')).toBeNull();
    });
});
