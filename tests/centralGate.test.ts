import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CentralGate, handleGateMessage, GateMessage } from '../src/background/centralGate';
import { GateClosedError, gatedFetch } from '../src/shared/carleton/gatedFetch';
import { CentralClient, SEARCH_FORM_TTL_MS } from '../src/shared/carleton/fetchSections';
import { BlockedError, NotLoggedInError, blockedSupportId } from '../src/shared/carleton/session';
import { loadDetailSchedule, loadSections } from '../src/shared/relay';
import { refreshMySchedule, REFRESH_INTERVAL_MS } from '../src/content/search/conflicts';
import { setRegisteredSchedule, getRegisteredAt } from '../src/shared/storage';

const TIMEOUT_PAGE = '<script>alert("Session timeout occurred")</script>';
const termPage = '<form action="bwysched.p_select_term_update" method="post"><input type="hidden" name="wsea_code" value="INT"><input type="hidden" name="session_id" value="S"><select name="term_code"><option value="202630">F</option></select><input type="submit" name="search_selected" value="Search"></form>';
const searchPage = '<form action="bwysched.p_course_search" method="post"><input type="hidden" name="term_code" value="202710"><input type="hidden" name="sel_subj" value="dummy"><input name="sel_number" value=""></form>';
const results = readFileSync(resolve(__dirname, 'fixtures/search-results.html'), 'utf8');

/** Fake Central: answers the three search steps, counting requests per step. */
const fakeCentral = (opts: { loggedOut?: () => boolean } = {}) => {
    const calls: string[] = [];
    const impl = vi.fn(async (url: string) => {
        const step = url.includes('p_select_term_s') ? 'term' : url.includes('p_select_term_update') ? 'select' : url.includes('p_course_search') ? 'search' : 'other';
        calls.push(step);
        if (opts.loggedOut?.()) return new Response(TIMEOUT_PAGE, { status: 200 });
        const html = step === 'term' ? termPage : step === 'select' ? searchPage : step === 'search' ? results : '<html></html>';
        return new Response(html, { status: 200 });
    });
    return { impl, calls };
};

describe('CentralGate', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('serves one holder at a time, in order, with a gap between requests', async () => {
        const gate = new CentralGate(() => Date.now(), 400, 20_000, 60_000);
        const order: number[] = [];
        const a = gate.acquire().then((g) => { order.push(1); return g; });
        const b = gate.acquire().then((g) => { order.push(2); return g; });
        const ga = await a;
        expect(ga.ok).toBe(true);
        await vi.advanceTimersByTimeAsync(1000);
        expect(order).toEqual([1]); // b waits while a holds the lease
        if (ga.ok) gate.release(ga.token);
        await vi.advanceTimersByTimeAsync(399);
        expect(order).toEqual([1]); // minimum gap after release
        await vi.advanceTimersByTimeAsync(1);
        expect(order).toEqual([1, 2]);
        await b;
        expect(gate.stats().maxConcurrent).toBe(1);
        expect(gate.stats().requests).toBe(2);
    });

    it('frees a lease that is never released', async () => {
        const gate = new CentralGate(() => Date.now(), 0, 20_000, 60_000);
        await gate.acquire();
        let second = false;
        gate.acquire().then(() => { second = true; });
        await vi.advanceTimersByTimeAsync(19_999);
        expect(second).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(second).toBe(true);
    });

    it('trips on a logged-out release: queued and new requests are refused until reset or expiry', async () => {
        const gate = new CentralGate(() => Date.now(), 0, 20_000, 60_000);
        const first = await gate.acquire();
        const queued = gate.acquire();
        if (first.ok) gate.release(first.token, true);
        expect(await queued).toEqual({ ok: false, code: 'not-logged-in' });
        expect(await gate.acquire()).toEqual({ ok: false, code: 'not-logged-in' });
        gate.reset();
        expect((await gate.acquire()).ok).toBe(true);
    });

    it('trip expires on its own', async () => {
        const gate = new CentralGate(() => Date.now(), 0, 20_000, 60_000);
        const g = await gate.acquire();
        if (g.ok) gate.release(g.token, true);
        await vi.advanceTimersByTimeAsync(60_001);
        expect((await gate.acquire()).ok).toBe(true);
    });

    it('ignores a release with a wrong token', async () => {
        const gate = new CentralGate(() => Date.now(), 0, 20_000, 60_000);
        await gate.acquire();
        gate.release(999);
        expect(gate.stats().active).toBe(1);
    });
});

/** Installs a fake extension runtime whose background owns `gate`; relay requests answer `relayAnswer`. */
const installRuntime = (gate: CentralGate, relayAnswer: () => unknown = () => ({ ok: true, data: 'relayed' })) => {
    const relayCalls: unknown[] = [];
    vi.stubGlobal('chrome', {
        runtime: {
            id: 'test',
            lastError: undefined,
            sendMessage: (msg: { action: string }, cb: (r: unknown) => void) => {
                if (msg.action === 'centralGate') handleGateMessage(gate, msg as GateMessage, cb);
                else if (msg.action === 'relay') { relayCalls.push(msg); cb(relayAnswer()); }
            },
        },
    });
    return { relayCalls };
};

describe('gatedFetch', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('passes straight through without the extension runtime', async () => {
        const impl = vi.fn(async () => new Response('x'));
        await gatedFetch(impl)('https://x/');
        expect(impl).toHaveBeenCalledOnce();
    });

    it('never has two requests in flight and keeps status and url', async () => {
        const gate = new CentralGate(() => Date.now(), 0);
        installRuntime(gate);
        let inFlight = 0;
        let max = 0;
        const impl = async (url: string) => {
            inFlight++;
            max = Math.max(max, inFlight);
            await new Promise((r) => setTimeout(r, 5));
            inFlight--;
            const res = new Response('ok', { status: 201 });
            Object.defineProperty(res, 'url', { value: url });
            return res;
        };
        const f = gatedFetch(impl);
        const all = await Promise.all([1, 2, 3, 4].map((i) => f(`https://central.carleton.ca/prod/p${i}`)));
        expect(max).toBe(1);
        expect(all[2].status).toBe(201);
        expect(all[2].url).toBe('https://central.carleton.ca/prod/p3');
        expect(await all[2].text()).toBe('ok');
        expect(gate.stats().requests).toBe(4);
    });

    it('GateClosedError counts as logged out', () => {
        expect(new GateClosedError()).toBeInstanceOf(NotLoggedInError);
    });

    it('trips the gate on a logged-out page, then refuses without sending', async () => {
        const gate = new CentralGate(() => Date.now(), 0);
        installRuntime(gate);
        const impl = vi.fn(async () => new Response(TIMEOUT_PAGE));
        const f = gatedFetch(impl);
        await f('https://x/1');
        await new Promise((r) => setTimeout(r, 0));
        await expect(f('https://x/2')).rejects.toBeInstanceOf(GateClosedError);
        expect(impl).toHaveBeenCalledOnce();
    });

});

describe('CentralClient request count', () => {
    it('opens the term once and then costs one request per course', async () => {
        const { impl, calls } = fakeCentral();
        const client = new CentralClient(impl as never, 'https://x/prod/');
        for (const n of ['1001', '1002', '1003', '1004', '1005']) await client.fetchSections('202710', { subject: 'COMP', number: n });
        expect(calls.filter((c) => c === 'term')).toHaveLength(1);
        expect(calls.filter((c) => c === 'select')).toHaveLength(1);
        expect(calls.filter((c) => c === 'search')).toHaveLength(5);
    });

    it('reopens the form after the TTL', async () => {
        let now = 0;
        const { impl, calls } = fakeCentral();
        const client = new CentralClient(impl as never, 'https://x/prod/', () => now);
        await client.fetchSections('202710', { subject: 'COMP', number: '1001' });
        now = SEARCH_FORM_TTL_MS + 1;
        await client.fetchSections('202710', { subject: 'COMP', number: '1002' });
        expect(calls.filter((c) => c === 'term')).toHaveLength(2);
    });
});

describe('loadSections (planner)', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('never requests Central from the extension page; always goes through a Central tab', async () => {
        const gate = new CentralGate(() => Date.now(), 0);
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);
        const { relayCalls } = installRuntime(gate);
        expect(await loadSections('202630', { subject: 'COMP', number: '1001' })).toEqual({ ok: true, data: 'relayed' });
        expect(await loadDetailSchedule('202630')).toEqual({ ok: true, data: 'relayed' });
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(relayCalls).toHaveLength(2);
    });
});

describe('firewall block page', () => {
    const BLOCK = "<html><head><title>Request Rejected</title></head><body>The requested URL was rejected. Please consult with your administrator.<br><br>Your support ID is: 7542741928089835909<br><br></body></html>";
    afterEach(() => vi.unstubAllGlobals());

    it('is detected with its support ID', () => {
        expect(blockedSupportId(BLOCK)).toBe('7542741928089835909');
        expect(blockedSupportId('<html><title>Search Results</title></html>')).toBeNull();
    });

    it('makes CentralClient throw BlockedError without retrying', async () => {
        const calls: string[] = [];
        const impl = async (url: string) => {
            calls.push(url);
            return new Response(url.includes('p_select_term_s') ? termPage : BLOCK);
        };
        const client = new CentralClient(impl as never, 'https://x/prod/');
        await expect(client.fetchSections('202630', { subject: 'COMP', number: '1001' })).rejects.toBeInstanceOf(BlockedError);
        expect(calls).toHaveLength(2); // term page + rejected term select, nothing more
    });

    it('closes the gate so nothing else is sent', async () => {
        const gate = new CentralGate(() => Date.now(), 0);
        installRuntime(gate);
        const impl = vi.fn(async () => new Response(BLOCK));
        const f = gatedFetch(impl);
        await f('https://x/1');
        await new Promise((r) => setTimeout(r, 0));
        await expect(f('https://x/2')).rejects.toBeInstanceOf(GateClosedError);
        expect(impl).toHaveBeenCalledOnce();
    });
});

describe('refreshMySchedule throttle', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('skips the Detail Schedule fetch when it was read recently, and fetches after the interval', async () => {
        const impl = vi.fn(async () => new Response('<div class="pagebodydiv"></div>'));
        vi.stubGlobal('fetch', impl);
        const now = 1_000_000_000;
        await setRegisteredSchedule('209910', [], now);
        await refreshMySchedule('209910', now + 1000);
        expect(impl).not.toHaveBeenCalled();
        await refreshMySchedule('209910', now + REFRESH_INTERVAL_MS + 1);
        expect(impl).toHaveBeenCalledOnce();
        expect(await getRegisteredAt('209910')).toBeGreaterThan(now);
    });
});
