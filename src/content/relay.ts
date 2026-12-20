import { getCentralClient } from '../shared/carleton/fetchSections';
import { resetGate } from '../shared/carleton/gatedFetch';
import { BlockedError, NotLoggedInError, buildAddToWorksheetEntries, CENTRAL_BASE, looksLoggedOut, parseTermOptions } from '../shared/carleton/session';
import { setCentralTerms } from '../shared/storage';
import { RELAY_TARGET, RelayEnvelope, RelayResponse } from '../shared/relay';

/**
 * Runs inside every Carleton Central page. Answers requests relayed from the planner page by performing
 * same-origin requests with the page's own session.
 *
 * Safety: the only write-ish operation is `addToWorksheet`, which does exactly what the "Proceed to Worksheet"
 * button on the search page does (opens the worksheet with the selected CRNs ticked). It never touches
 * registration, saving, or dropping.
 */
const client = getCentralClient();

// A Central page that loaded normally means the user is logged in (again): let extension requests through.
if (!looksLoggedOut(document.documentElement.outerHTML)) resetGate();

// The course search "Select Term" page lists the terms open for searching: remember them for the planner.
if (/bwysched\.p_select_term_s/i.test(location.pathname)) setCentralTerms(parseTermOptions(document)).catch(() => undefined);

const handle = async (env: RelayEnvelope): Promise<RelayResponse> => {
    const req = env.request;
    try {
        switch (req.op) {
            case 'ping':
                return { ok: true, data: 'pong' };
            case 'fetchSections':
                return { ok: true, data: await client.fetchSections(req.term, req.course) };
            case 'fetchDetailSchedule':
                return { ok: true, data: await client.fetchDetailSchedule(req.term) };
            case 'addToWorksheet': {
                const ctx = await client.termContext(req.term);
                const form = document.createElement('form');
                form.method = 'post';
                form.action = `${CENTRAL_BASE}bwysched.p_list_sections_chk`;
                form.style.display = 'none';
                for (const [name, value] of buildAddToWorksheetEntries(ctx, req.crns)) {
                    const input = document.createElement('input');
                    input.type = 'hidden';
                    input.name = name;
                    input.value = value;
                    form.appendChild(input);
                }
                document.body.appendChild(form);
                // Navigate after replying so the response can be delivered first.
                setTimeout(() => form.submit(), 50);
                return { ok: true, data: 'submitted' };
            }
        }
    } catch (e) {
        if (e instanceof BlockedError) return { ok: false, error: e.message, code: 'blocked' };
        if (e instanceof NotLoggedInError) return { ok: false, error: e.message, code: 'not-logged-in' };
        return { ok: false, error: e instanceof Error ? e.message : String(e), code: 'failed' };
    }
};

chrome.runtime.onMessage.addListener((message: RelayEnvelope, _sender, sendResponse) => {
    if (message?.target !== RELAY_TARGET) return false;
    handle(message).then(sendResponse);
    return true;
});
