import { Course, Section } from './types';

/**
 * Messaging between extension pages (planner) and a Carleton Central tab.
 *
 * Every Central request from the planner goes through this relay: a content script in a logged-in Central tab performs
 * it same-origin, waiting its turn at the background gate (background/centralGate.ts).
 */
export type RelayRequest =
    | { op: 'ping' }
    | { op: 'fetchSections'; term: string; course: Course }
    | { op: 'fetchDetailSchedule'; term: string }
    | { op: 'addToWorksheet'; term: string; crns: string[] };

export type RelayResponse<T = unknown> = { ok: true; data: T } | { ok: false; error: string; code?: 'no-central-tab' | 'not-logged-in' | 'blocked' | 'failed' };

export const RELAY_TARGET = 'ccp-relay';

/** Wire format used between background and content script. */
export interface RelayEnvelope {
    target: typeof RELAY_TARGET;
    request: RelayRequest;
}

/** Sends a request to Carleton Central through the background worker (which finds a Central tab). */
export const sendRelay = <T>(request: RelayRequest): Promise<RelayResponse<T>> =>
    new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage({ action: 'relay', request }, (res: RelayResponse<T> | undefined) => {
                if (chrome.runtime.lastError || !res) {
                    resolve({ ok: false, error: chrome.runtime.lastError?.message ?? 'No response', code: 'failed' });
                } else {
                    resolve(res);
                }
            });
        } catch (e) {
            resolve({ ok: false, error: String(e), code: 'failed' });
        }
    });

/**
 * Loads sections for a course through a Central tab. The planner never requests Central itself: Carleton's web firewall
 * rejects cross-origin POSTs from the extension page ("Request Rejected"), and those violations can end the session.
 */
export const loadSections = (term: string, course: Course): Promise<RelayResponse<Section[]>> =>
    sendRelay<Section[]>({ op: 'fetchSections', term, course });

/** Loads the user's registered classes for a term (Detail Schedule) through a Central tab. */
export const loadDetailSchedule = (term: string): Promise<RelayResponse<Section[]>> =>
    sendRelay<Section[]>({ op: 'fetchDetailSchedule', term });
