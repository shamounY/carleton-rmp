/**
 * Helpers for talking to the logged-in Carleton Central (Banner) forms.
 *
 * Findings from the logged-in site (spike a/e):
 *  - The term page is `bwysched.p_select_term_s?wsea_code=INT`; its form posts to `p_select_term_update`.
 *  - `p_select_term_update` with `search_selected` returns the search form; that form posts to
 *    `p_course_search`. The Oracle backend returns HTTP 500 unless the hidden `sel_*=dummy`
 *    entry comes BEFORE the real values of the same name, so values are inserted right after it.
 *  - The results form posts to `p_list_sections_chk`, with `select_action=<crn>` repeated and a trailing
 *    hidden `select_action=dummy`.
 *  - `bwskfshd.P_CrseSchdDetl?term_in=<term>` returns the whole term's detail schedule.
 */

export type Entries = [string, string][];

export const CENTRAL_ORIGIN = 'https://central.carleton.ca';
export const CENTRAL_BASE = `${CENTRAL_ORIGIN}/prod/`;
/** wsea_code used by the logged-in (internal) pages; the guest page uses EXT. */
export const WSEA_INTERNAL = 'INT';

/** Thrown when Central answers with a login / timeout page instead of the requested page. */
export class NotLoggedInError extends Error {
    constructor(message = 'Not logged in to Carleton Central') {
        super(message);
        this.name = 'NotLoggedInError';
    }
}

/** Reads a form's successful controls as ordered name/value entries (submit buttons excluded). */
export const formEntries = (form: HTMLFormElement): Entries => {
    const out: Entries = [];
    for (const el of Array.from(form.elements) as (HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement)[]) {
        if (!el.name || (el as HTMLInputElement).disabled) continue;
        const type = (el as HTMLInputElement).type;
        if (type === 'submit' || type === 'button' || type === 'image' || type === 'reset' || type === 'file') continue;
        if ((type === 'checkbox' || type === 'radio') && !(el as HTMLInputElement).checked) continue;
        if (el.tagName === 'SELECT') {
            const sel = el as HTMLSelectElement;
            if (sel.multiple) {
                for (const o of Array.from(sel.selectedOptions)) out.push([el.name, o.value]);
            } else {
                const o = sel.selectedOptions[0] ?? sel.options[0];
                if (o) out.push([el.name, o.value]);
            }
            continue;
        }
        out.push([el.name, (el as HTMLInputElement).value]);
    }
    return out;
};

export interface FormContext {
    wsea_code: string;
    term_code: string;
    session_id: string;
    ws_numb: string;
}

/** Reads wsea_code / term_code / session_id / ws_numb hidden fields from any Central form on the page. */
export const readFormContext = (doc: ParentNode): FormContext | null => {
    const get = (name: string) => doc.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value ?? '';
    const session = get('session_id');
    if (!session) return null;
    return {
        wsea_code: get('wsea_code') || WSEA_INTERNAL,
        term_code: get('term_code'),
        session_id: session,
        ws_numb: get('ws_numb'),
    };
};

const toBody = (entries: Entries) => {
    const p = new URLSearchParams();
    for (const [k, v] of entries) p.append(k, v);
    return p;
};

/** Body for `p_select_term_update` that opens the search form for a term. */
export const buildTermSelectBody = (termForm: Entries, termCode: string, buttonName = 'search_selected', buttonValue = 'Search'): URLSearchParams => {
    const entries = termForm.filter(([k]) => k !== 'term_code');
    entries.push(['term_code', termCode], [buttonName, buttonValue]);
    return toBody(entries);
};

/**
 * Body for `p_course_search`: the search form's entries with `sel_subj` and `sel_number` filled in.
 * Keeps the leading `sel_subj=dummy`, then inserts the subject (required by the Oracle backend).
 */
export const buildCourseSearchBody = (searchForm: Entries, subject: string, number: string): URLSearchParams => {
    const out: Entries = [];
    let inserted = false;
    for (const [k, v] of searchForm) {
        if (k === 'sel_number') continue;
        if (k === 'sel_subj' && v === '') continue;
        out.push([k, v]);
        if (k === 'sel_subj' && v === 'dummy' && !inserted) {
            out.push(['sel_subj', subject]);
            inserted = true;
        }
    }
    if (!inserted) out.push(['sel_subj', 'dummy'], ['sel_subj', subject]);
    out.push(['sel_number', number]);
    return toBody(out);
};

/**
 * Entries for "Proceed to Worksheet" (`p_list_sections_chk`) with the given CRNs checked.
 * This only opens the worksheet with those courses; it never registers anything.
 */
export const buildAddToWorksheetEntries = (ctx: FormContext, crns: string[]): Entries => {
    const entries: Entries = [
        ['wsea_code', ctx.wsea_code],
        ['term_code', ctx.term_code],
        ['session_id', ctx.session_id],
        ['ws_numb', ctx.ws_numb],
    ];
    for (const crn of crns) {
        if (/^\d{5}$/.test(crn)) entries.push(['select_action', crn]);
    }
    entries.push(['select_action', 'dummy']);
    return entries;
};

export const buildAddToWorksheetBody = (ctx: FormContext, crns: string[]): URLSearchParams =>
    toBody(buildAddToWorksheetEntries(ctx, crns));

/** Thrown when Carleton's web firewall answers "Request Rejected" instead of the page. */
export class BlockedError extends Error {
    constructor(public supportId = '') {
        super(`Carleton Central's firewall rejected the request${supportId ? ` (support ID ${supportId})` : ''}. The extension stopped sending requests; reload the Carleton Central tab and try again later.`);
        this.name = 'BlockedError';
    }
}

/** Detects the web firewall's block page; returns its support ID ('' when absent), or null when not blocked. */
export const blockedSupportId = (html: string): string | null => {
    if (!/<title>\s*Request Rejected\s*<\/title>|The requested URL was rejected/i.test(html)) return null;
    return html.match(/support ID is:?\s*(\d+)/i)?.[1] ?? '';
};

/** Detects Central's login / session-timeout responses. */
export const looksLoggedOut = (html: string): boolean =>
    /Session timeout occurred/i.test(html) || (/P_WWWLogin|IDMSESSID_;/i.test(html) && html.length < 2000);

/** Term codes offered by a Central term picker (`select[name="term_code"]`), e.g. on `p_select_term_s`. */
export const parseTermOptions = (doc: ParentNode): string[] => {
    const select = doc.querySelector<HTMLSelectElement>('select[name="term_code"]');
    if (!select) return [];
    const codes = Array.from(select.options).map((o) => o.value.trim()).filter((v) => /^\d{4}(10|20|30)$/.test(v));
    return Array.from(new Set(codes)).sort();
};
