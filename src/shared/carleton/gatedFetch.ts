import { NotLoggedInError, blockedSupportId, looksLoggedOut } from './session';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Thrown without sending anything: a recent request already found the session ended. */
export class GateClosedError extends NotLoggedInError {
    readonly gateClosed = true;
    constructor() {
        super('Carleton Central stopped answering normally (logged out, or a request was rejected). Reload the Carleton Central tab, log in if asked, then try again.');
        this.name = 'GateClosedError';
    }
}

type Grant = { ok: true; token: number } | { ok: false; code: string };

const hasRuntime = () =>
    typeof chrome !== 'undefined' && !!chrome.runtime?.id && typeof chrome.runtime.sendMessage === 'function';

const send = <T>(message: unknown): Promise<T | undefined> =>
    new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage(message, (res: T) => {
                resolve(chrome.runtime.lastError ? undefined : res);
            });
        } catch {
            resolve(undefined);
        }
    });

/** Rebuilds a response from already-read text, keeping status and final URL. */
const rebuild = (res: Response, text: string): Response => {
    const nullBody = res.status === 204 || res.status === 205 || res.status === 304;
    let out: Response;
    try {
        out = new Response(nullBody ? null : text, { status: res.status, statusText: res.statusText, headers: res.headers });
    } catch {
        // Status outside 200-599 (opaque responses): keep text and URL, report as a failure.
        out = new Response(text, { status: 502 });
    }
    Object.defineProperty(out, 'url', { value: res.url });
    return out;
};

/**
 * Wraps a fetch so every Central request waits for its turn at the background gate (see background/centralGate.ts),
 * reads the whole body while holding the turn (so the rotated SESSID cookie is stored before the next request starts),
 * and reports logged-out answers. Without the extension runtime (unit tests) it passes straight through.
 */
export const gatedFetch = (fetchImpl: FetchLike): FetchLike => async (input, init) => {
    if (!hasRuntime()) return fetchImpl(input, init);
    const grant = await send<Grant>({ action: 'centralGate', op: 'acquire' });
    if (grant && !grant.ok) throw new GateClosedError();
    // No answer from the background (extension reloading): go ahead ungated rather than fail.
    const token = grant?.ok ? grant.token : null;
    let loggedOut = false;
    try {
        const res = await fetchImpl(input, init);
        const text = await res.text();
        // A firewall block also stops all further requests: more of them would only add violations.
        loggedOut = looksLoggedOut(text) || blockedSupportId(text) !== null;
        return rebuild(res, text);
    } finally {
        if (token !== null) void send({ action: 'centralGate', op: 'release', token, loggedOut });
    }
};

/** Tells the gate the user is logged in again (a Central page loaded normally). */
export const resetGate = (): void => {
    if (hasRuntime()) void send({ action: 'centralGate', op: 'reset' });
};

/** Gate counters, for tests and debugging. */
export const gateStats = () => (hasRuntime() ? send({ action: 'centralGate', op: 'stats' }) : Promise.resolve(undefined));
