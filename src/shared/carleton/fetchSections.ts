import { Section, Course } from '../types';
import { parseSections } from './parseSearchResults';
import { parseDetailSchedule } from './parseDetailSchedule';
import { parseCourseDetails, CourseDetails } from './parseCourseDetails';
import { FetchLike, gatedFetch } from './gatedFetch';
import {
    BlockedError, blockedSupportId, CENTRAL_BASE, Entries, FormContext, NotLoggedInError, WSEA_INTERNAL, buildCourseSearchBody, buildTermSelectBody, formEntries,
    looksLoggedOut, parseTermOptions, readFormContext,
} from './session';
import { setCentralTerms } from '../storage';

export type { FetchLike };

/** How long an opened search form (and its session fields) is reused before opening a fresh one. */
export const SEARCH_FORM_TTL_MS = 10 * 60 * 1000;

const parseHtml = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');

/**
 * Same-origin client for read-only Carleton Central requests (search, course details, detail schedule).
 * `fetchImpl` is window.fetch inside a content script, or a direct cross-origin fetch from the planner page.
 */
export class CentralClient {
    private searchForms = new Map<string, { entries: Entries; at: number }>();

    constructor(private fetchImpl: FetchLike, private base: string = CENTRAL_BASE, private now: () => number = () => Date.now()) {}

    /** Throws NotLoggedInError when the response was redirected away from Central or to a login page. */
    private checkFinalUrl(res: Response): void {
        const url = typeof res.url === 'string' ? res.url : '';
        if (!url) return;
        let final: URL;
        try {
            final = new URL(url);
        } catch {
            return;
        }
        if (final.host !== new URL(this.base).host || /login|P_WWWLogin|P_ValLogin/i.test(final.pathname + final.search)) {
            throw new NotLoggedInError();
        }
    }

    /** Throws BlockedError on the web firewall's "Request Rejected" page. */
    private static checkBlocked(html: string): void {
        const id = blockedSupportId(html);
        if (id !== null) throw new BlockedError(id);
    }

    private async get(path: string): Promise<{ html: string; doc: Document }> {
        const res = await this.fetchImpl(this.base + path, { credentials: 'include' });
        if (!res.ok) throw new Error(`Carleton Central returned ${res.status}`);
        this.checkFinalUrl(res);
        const html = await res.text();
        CentralClient.checkBlocked(html);
        if (looksLoggedOut(html)) throw new NotLoggedInError();
        return { html, doc: parseHtml(html) };
    }

    private async post(path: string, body: URLSearchParams): Promise<{ html: string; doc: Document }> {
        const res = await this.fetchImpl(this.base + path, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: body.toString(),
        });
        if (!res.ok) throw new Error(`Carleton Central returned ${res.status}`);
        this.checkFinalUrl(res);
        const html = await res.text();
        CentralClient.checkBlocked(html);
        if (looksLoggedOut(html)) throw new NotLoggedInError();
        return { html, doc: parseHtml(html) };
    }

    /** Loads the term page, remembering the terms it offers (so the planner learns new terms at no extra cost). */
    private async termPage(): Promise<Document> {
        const { doc } = await this.get(`bwysched.p_select_term_s?wsea_code=${WSEA_INTERNAL}`);
        await setCentralTerms(parseTermOptions(doc)).catch(() => undefined);
        return doc;
    }

    /** Opens the search form for a term (cached per client for SEARCH_FORM_TTL_MS, so each course costs one request). */
    private async searchForm(term: string): Promise<Entries> {
        const cached = this.searchForms.get(term);
        if (cached && this.now() - cached.at < SEARCH_FORM_TTL_MS) return cached.entries;
        const doc = await this.termPage();
        const termForm = doc.querySelector<HTMLFormElement>('form[action*="p_select_term_update"]');
        if (!termForm) throw new NotLoggedInError('Carleton Central term page not found');
        const button = termForm.querySelector<HTMLInputElement>('input[name="search_selected"]');
        const body = buildTermSelectBody(formEntries(termForm), term, 'search_selected', button?.value ?? 'Search');
        const res = await this.post('bwysched.p_select_term_update', body);
        const searchForm = res.doc.querySelector<HTMLFormElement>('form[action*="p_course_search"]');
        if (!searchForm) throw new Error('Could not open the course search form');
        const entries = formEntries(searchForm);
        this.searchForms.set(term, { entries, at: this.now() });
        return entries;
    }

    /** Searches one course (e.g. COMP 2404) and returns all of its sections. */
    async fetchSections(term: string, course: Course): Promise<Section[]> {
        const form = await this.searchForm(term);
        let res;
        try {
            res = await this.post('bwysched.p_course_search', buildCourseSearchBody(form, course.subject, course.number));
        } catch (e) {
            // Session ids can go stale; retry once with a fresh form (never after a logout or a firewall block).
            if (e instanceof NotLoggedInError || e instanceof BlockedError) throw e;
            this.searchForms.delete(term);
            const fresh = await this.searchForm(term);
            res = await this.post('bwysched.p_course_search', buildCourseSearchBody(fresh, course.subject, course.number));
        }
        return parseSections(res.doc).map((s) => ({ ...s, term }));
    }

    /** Fetches the whole term's Detail Schedule (registered classes). */
    async fetchDetailSchedule(term: string): Promise<Section[]> {
        const { doc } = await this.get(`bwskfshd.P_CrseSchdDetl?term_in=${term}`);
        const sections = parseDetailSchedule(doc).map((s) => ({ ...s, term: s.term ?? term }));
        if (!sections.length && !doc.querySelector('.pagebodydiv, .infotext, table.datadisplaytable')) {
            throw new Error('Unexpected response from Carleton Central. Open Carleton Central and check you are logged in.');
        }
        return sections;
    }

    /** Fetches a `p_display_course_s` link (relative or absolute) and parses the description. */
    async fetchCourseDetails(href: string): Promise<CourseDetails> {
        const path = href.replace(/^https?:\/\/central\.carleton\.ca\/prod\//, '').replace(/^\/prod\//, '');
        const { doc } = await this.get(path);
        return parseCourseDetails(doc);
    }

    /** Reads the hidden session fields (wsea_code, session_id ...) from the term page, for the given term. */
    async termContext(term: string): Promise<FormContext> {
        const doc = await this.termPage();
        const ctx = readFormContext(doc);
        if (!ctx) throw new NotLoggedInError();
        return { ...ctx, term_code: term };
    }
}

let shared: CentralClient | null = null;

/**
 * The one CentralClient of this content script (same-origin requests in a Central tab). Every request goes through the
 * background gate, and the search form is reused across courses.
 */
export const getCentralClient = (): CentralClient =>
    (shared ??= new CentralClient(gatedFetch((url, init) => fetch(url, init))));
