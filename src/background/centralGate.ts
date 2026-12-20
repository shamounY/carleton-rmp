/**
 * Serializes every request the extension makes to Carleton Central, across all extension pages and content scripts.
 *
 * Banner issues a new SESSID cookie on every response. Two requests in flight at once (or a burst of them) can make
 * Banner see a stale session id and end the user's session. All Central requests therefore ask this gate for a turn:
 * one holder at a time, FIFO, with a minimum gap between requests. When a request comes back as a login / timeout
 * page, the gate "trips" and refuses further requests (without sending them) until a Central page loads normally
 * again or the trip expires.
 */

export const MIN_GAP_MS = 400;
export const LEASE_TIMEOUT_MS = 20_000;
export const TRIP_MS = 60_000;

export type GateGrant = { ok: true; token: number } | { ok: false; code: 'not-logged-in' };

export interface GateStats {
    requests: number;
    maxConcurrent: number;
    active: number;
    queued: number;
    tripped: boolean;
}

export type GateMessage =
    | { action: 'centralGate'; op: 'acquire' }
    | { action: 'centralGate'; op: 'release'; token: number; loggedOut?: boolean }
    | { action: 'centralGate'; op: 'reset' }
    | { action: 'centralGate'; op: 'stats' };

export class CentralGate {
    private queue: ((grant: GateGrant) => void)[] = [];
    private holder: { token: number; timer: ReturnType<typeof setTimeout> } | null = null;
    private nextToken = 1;
    private lastRelease = 0;
    private waiting: ReturnType<typeof setTimeout> | null = null;
    private trippedUntil = 0;
    private requests = 0;
    private active = 0;
    private maxConcurrent = 0;

    constructor(
        private now: () => number = () => Date.now(),
        private minGap = MIN_GAP_MS,
        private leaseTimeout = LEASE_TIMEOUT_MS,
        private tripMs = TRIP_MS,
    ) {}

    get tripped(): boolean {
        return this.now() < this.trippedUntil;
    }

    acquire(): Promise<GateGrant> {
        if (this.tripped) return Promise.resolve({ ok: false, code: 'not-logged-in' });
        return new Promise((resolve) => {
            this.queue.push(resolve);
            this.pump();
        });
    }

    release(token: number, loggedOut = false): void {
        if (!this.holder || this.holder.token !== token) return;
        clearTimeout(this.holder.timer);
        this.holder = null;
        this.active--;
        this.lastRelease = this.now();
        if (loggedOut) this.trip();
        this.pump();
    }

    /** Called when a Central page loads normally (the user is logged in again). */
    reset(): void {
        this.trippedUntil = 0;
    }

    stats(): GateStats {
        return { requests: this.requests, maxConcurrent: this.maxConcurrent, active: this.active, queued: this.queue.length, tripped: this.tripped };
    }

    private trip(): void {
        this.trippedUntil = this.now() + this.tripMs;
        this.rejectQueued();
    }

    private rejectQueued(): void {
        const queued = this.queue.splice(0);
        for (const resolve of queued) resolve({ ok: false, code: 'not-logged-in' });
    }

    private pump(): void {
        if (this.holder || this.waiting || !this.queue.length) return;
        if (this.tripped) {
            this.rejectQueued();
            return;
        }
        const wait = this.lastRelease + this.minGap - this.now();
        if (wait > 0) {
            this.waiting = setTimeout(() => {
                this.waiting = null;
                this.pump();
            }, wait);
            return;
        }
        const resolve = this.queue.shift()!;
        const token = this.nextToken++;
        // A context that dies while holding the lease must not block everyone else forever.
        const timer = setTimeout(() => this.release(token), this.leaseTimeout);
        this.holder = { token, timer };
        this.requests++;
        this.active++;
        this.maxConcurrent = Math.max(this.maxConcurrent, this.active);
        resolve({ ok: true, token });
    }
}

/** Handles a gate message; returns true when the response will be sent asynchronously. */
export const handleGateMessage = (gate: CentralGate, msg: GateMessage, sendResponse: (r: unknown) => void): boolean => {
    switch (msg.op) {
        case 'acquire':
            gate.acquire().then(sendResponse);
            return true;
        case 'release':
            gate.release(msg.token, !!msg.loggedOut);
            sendResponse({ ok: true });
            return false;
        case 'reset':
            gate.reset();
            sendResponse({ ok: true });
            return false;
        case 'stats':
            sendResponse(gate.stats());
            return false;
    }
    return false;
};
