/**
 * Typed wrapper around chrome.storage.local with an in-memory fallback so the same code
 * runs in unit tests and in pages where the chrome API is unavailable.
 *
 * Keys: settings, central:terms, planner:<term>, registered:<term>, registeredAt:<term>, worksheet:<term>, details:<term>:<crn>, themePreference
 */
import { Course, Section } from './types';

export interface Settings {
    rmp: boolean;
    conflicts: boolean;
    filters: boolean;
    details: boolean;
    calendarExport: boolean;
    termView: boolean;
    buildings: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
    rmp: true,
    conflicts: true,
    filters: true,
    details: true,
    calendarExport: true,
    termView: true,
    buildings: true,
};

export interface PlannerState {
    courses: Course[];
    /** Fetched sections keyed by "SUBJ 1234" */
    sections: Record<string, Section[]>;
    locked: string[];
    excluded: string[];
    unavailable: { day: string; start: number; end: number }[];
    openOnly: boolean;
}

export const EMPTY_PLANNER: PlannerState = {
    courses: [], sections: {}, locked: [], excluded: [], unavailable: [], openOnly: true,
};

const memory: Record<string, unknown> = {};

const hasChrome = () => typeof chrome !== 'undefined' && !!chrome.storage?.local;

/** Reads a value, returning the fallback when absent. */
export const getValue = async <T>(key: string, fallback: T): Promise<T> => {
    if (hasChrome()) {
        const res = await chrome.storage.local.get([key]);
        return (res[key] as T | undefined) ?? fallback;
    }
    return (memory[key] as T | undefined) ?? fallback;
};

/** Writes a value. */
export const setValue = async <T>(key: string, value: T): Promise<void> => {
    if (hasChrome()) {
        await chrome.storage.local.set({ [key]: value });
    } else {
        memory[key] = value;
    }
};

/** Removes a value. */
export const removeValue = async (key: string): Promise<void> => {
    if (hasChrome()) {
        await chrome.storage.local.remove(key);
    } else {
        delete memory[key];
    }
};

export const getSettings = async (): Promise<Settings> => ({
    ...DEFAULT_SETTINGS,
    ...(await getValue<Partial<Settings>>('settings', {})),
});

export const setSettings = (s: Settings) => setValue('settings', s);

export const getPlanner = async (term: string): Promise<PlannerState> => ({
    ...EMPTY_PLANNER,
    ...(await getValue<Partial<PlannerState>>(`planner:${term}`, {})),
});

export const setPlanner = (term: string, s: PlannerState) => setValue(`planner:${term}`, s);

export const CENTRAL_TERMS_KEY = 'central:terms';

/** Term codes Carleton Central last offered in its term picker, with when they were seen. */
export interface CentralTerms {
    codes: string[];
    at: number;
}

export const getCentralTerms = (): Promise<CentralTerms | null> => getValue<CentralTerms | null>(CENTRAL_TERMS_KEY, null);

/** Remembers Central's term list. Empty lists are ignored and an unchanged list is not rewritten. */
export const setCentralTerms = async (codes: string[], now = Date.now()): Promise<void> => {
    if (!codes.length) return;
    const prev = await getCentralTerms();
    if (prev && prev.codes.join() === codes.join()) return;
    await setValue<CentralTerms>(CENTRAL_TERMS_KEY, { codes, at: now });
};

/** Merges schedules by CRN, preferring entries whose meetings carry dates and buildings. */
export const mergeSchedules = (existing: Section[], incoming: Section[]): Section[] => {
    const map = new Map<string, Section>();
    const rich = (s: Section) => s.meetings.some((m) => m.startDate);
    for (const s of [...existing, ...incoming]) {
        const prev = map.get(s.crn);
        if (!prev || rich(s) || !rich(prev)) map.set(s.crn, s);
    }
    return Array.from(map.values());
};

/** Registered sections (from the Detail Schedule) for a term. */
export const getRegisteredSchedule = (term: string): Promise<Section[]> => getValue<Section[]>(`registered:${term}`, []);

/** Replaces the registered sections for a term and records when they were read. */
export const setRegisteredSchedule = async (term: string, sections: Section[], now = Date.now()): Promise<void> => {
    await setValue(`registered:${term}`, sections);
    await setValue(`registeredAt:${term}`, now);
};

/** When the registered sections for a term were last read from Central (0 = never). */
export const getRegisteredAt = (term: string): Promise<number> => getValue<number>(`registeredAt:${term}`, 0);

/** Worksheet sections for a term. */
export const getWorksheetSchedule = (term: string): Promise<Section[]> => getValue<Section[]>(`worksheet:${term}`, []);

/** Replaces the worksheet sections for a term. */
export const setWorksheetSchedule = (term: string, sections: Section[]): Promise<void> => setValue(`worksheet:${term}`, sections);

/** Union used for conflict checks: registered data wins ties. */
export const getMySchedule = async (term: string): Promise<Section[]> =>
    mergeSchedules(await getWorksheetSchedule(term), await getRegisteredSchedule(term));
