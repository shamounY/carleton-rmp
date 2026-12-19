import { Course, DayCode, Meeting, Section, courseKey } from './types';
import { overlap } from './time';
import { walkMinutes } from './buildings';

/** A valid way to take a course: a primary section plus the linked tutorials / labs it requires. */
export interface Bundle {
    course: string;
    primary: Section;
    sections: Section[];
}

export interface BundleOptions {
    openOnly?: boolean;
    /** Special-topics courses: only primaries with this title (plus their linked sections) are used */
    topic?: string;
    /** CRNs the user never wants */
    excluded?: Set<string>;
    /** CRNs the user insists on; a course with a locked CRN only yields bundles containing it */
    locked?: Set<string>;
}

export interface UnavailableTime {
    day: DayCode;
    start: number;
    end: number;
}

export interface SolveOptions {
    max?: number;
    /** Fixed commitments (registered classes you are keeping) */
    busy?: Meeting[];
    unavailable?: UnavailableTime[];
}

export type Schedule = Bundle[];

const sectionId = (s: { subject: string; number: string; section: string }) => `${s.subject} ${s.number} ${s.section}`;

/** A section is a primary when it carries credit or does not point back to another section. */
export const isPrimary = (s: Section): boolean => s.credits > 0 || s.requirements.length === 0;

/** True when the section's status lets a student register (or they already hold a seat in it). */
export const isOpen = (s: Section): boolean => /^(open|already registered)$/i.test(s.status.trim());

const meetingsConflict = (a: Section[], b: Section[]): boolean => {
    for (const x of a) for (const y of b) for (const m of x.meetings) for (const n of y.meetings) if (overlap(m, n)) return true;
    return false;
};

/** Do any two sections inside the list conflict? */
const selfConflict = (list: Section[]): boolean => {
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (meetingsConflict([list[i]], [list[j]])) return true;
    return false;
};

/**
 * The sections that belong to one topic of a special-topics course: its primaries (title === topic) plus every section
 * those primaries reference through their requirement groups. Sections only linked from other topics are left out.
 */
const topicSections = (courseSections: Section[], topic: string): Section[] => {
    const primaries = courseSections.filter((s) => isPrimary(s) && s.title === topic);
    const ids = new Set<string>();
    for (const p of primaries) for (const g of p.requirements) for (const o of g.options) ids.add(sectionId(o));
    return courseSections.filter((s) => primaries.includes(s) || ids.has(sectionId(s)));
};

/**
 * Turns one course's sections into the list of bundles that satisfy every "Also Register in" group.
 * Groups are ANDed; the options inside a group are alternatives.
 */
export const buildBundles = (courseSections: Section[], opts: BundleOptions = {}): Bundle[] => {
    const ok = (s: Section) => !opts.excluded?.has(s.crn) && (!opts.openOnly || isOpen(s));
    const byId = new Map<string, Section[]>();
    for (const s of courseSections) {
        const id = sectionId(s);
        byId.set(id, [...(byId.get(id) ?? []), s]);
    }
    const bundles: Bundle[] = [];
    for (const primary of courseSections.filter(isPrimary)) {
        if (!ok(primary)) continue;
        if (opts.topic !== undefined && primary.title !== opts.topic) continue;
        // Candidate lists per requirement group.
        const groups: Section[][] = primary.requirements.map((g) => {
            const cands: Section[] = [];
            for (const o of g.options) {
                for (const c of byId.get(sectionId(o)) ?? []) if (c.crn !== primary.crn && ok(c) && !cands.includes(c)) cands.push(c);
            }
            return cands;
        });
        if (groups.some((g) => g.length === 0)) continue;
        const combos: Section[][] = [[]];
        for (const g of groups) {
            const next: Section[][] = [];
            for (const base of combos) for (const c of g) if (!base.includes(c)) next.push([...base, c]);
            combos.length = 0;
            combos.push(...next);
        }
        for (const extra of combos) {
            const sections = [primary, ...extra];
            if (selfConflict(sections)) continue;
            bundles.push({ course: courseKey(primary), primary, sections });
        }
    }
    const locked = opts.locked ?? new Set<string>();
    const scope = opts.topic !== undefined ? topicSections(courseSections, opts.topic) : courseSections;
    const lockedHere = scope.filter((s) => locked.has(s.crn)).map((s) => s.crn);
    if (lockedHere.length) return bundles.filter((b) => lockedHere.every((crn) => b.sections.some((s) => s.crn === crn)));
    return bundles;
};

/**
 * Distinct lecture titles of a course. More than one means a special-topics course (e.g. COMP 4900), where each
 * title is a different class and sections must not be swapped for one another.
 */
export const topicsOf = (courseSections: Section[] | undefined): string[] =>
    Array.from(new Set((courseSections ?? []).filter(isPrimary).map((s) => s.title).filter(Boolean))).sort();

/** Placeholder topic for a topics course whose topic has not been chosen yet (matches no section). */
export const NO_TOPIC = '\u0000';

export const isTopicsCourse = (courseSections: Section[] | undefined): boolean => topicsOf(courseSections).length > 1;

/** Bundle options for one planner entry; a topics course without a chosen topic yields nothing until one is picked. */
const optionsFor = (course: Course, courseSections: Section[] | undefined, opts: BundleOptions): BundleOptions =>
    isTopicsCourse(courseSections) ? { ...opts, topic: course.topic ?? NO_TOPIC } : opts;

/**
 * Explains why a course has no bundles, so the planner can tell the user what to change.
 * Returns null when the course has at least one bundle.
 */
export const explainNoBundles = (courseSections: Section[] | undefined, opts: BundleOptions = {}): string | null => {
    if (!courseSections) return 'Sections not loaded yet';
    if (courseSections.length === 0) return 'No sections found this term';
    if (opts.topic !== undefined) {
        if (opts.topic === NO_TOPIC) return 'Pick a topic';
        const ofTopic = topicSections(courseSections, opts.topic);
        if (!ofTopic.some(isPrimary)) return 'This topic is not offered this term';
        if (buildBundles(courseSections, opts).length) return null;
        return explainNoBundles(ofTopic, { ...opts, topic: undefined });
    }
    if (buildBundles(courseSections, opts).length) return null;
    const excluded = courseSections.filter((s) => opts.excluded?.has(s.crn)).length;
    if (excluded === courseSections.length) return 'Every section is excluded';
    const primaries = courseSections.filter(isPrimary);
    if (opts.openOnly && primaries.length && primaries.every((s) => !isOpen(s))) return 'No open sections (untick "Open sections only")';
    if (buildBundles(courseSections, {}).length === 0) return 'Its lectures and tutorials/labs never fit together';
    if (excluded) return `${excluded} section(s) excluded`;
    if (opts.locked && courseSections.some((s) => opts.locked!.has(s.crn))) return 'Locked sections rule out every option';
    return 'Filtered out by "Open sections only"';
};

const hitsUnavailable =(b: Bundle, unavailable: UnavailableTime[]): boolean =>
    b.sections.some((s) =>
        s.meetings.some((m) =>
            !m.online && m.start !== null && m.end !== null &&
            unavailable.some((u) => m.days.includes(u.day) && m.start! < u.end && u.start < m.end!),
        ),
    );

const conflictsBusy = (b: Bundle, busy: Meeting[]): boolean =>
    b.sections.some((s) => s.meetings.some((m) => busy.some((x) => overlap(m, x))));

/**
 * Generates conflict-free schedules by backtracking over courses (fewest bundles first).
 * Returns at most `max` schedules, each ordered like `bundlesPerCourse`.
 */
export const generateSchedules = (bundlesPerCourse: Bundle[][], opts: SolveOptions = {}): Schedule[] => {
    const max = opts.max ?? 2000;
    if (bundlesPerCourse.some((b) => b.length === 0)) return [];
    const usable = bundlesPerCourse.map((list) =>
        list.filter((b) => !hitsUnavailable(b, opts.unavailable ?? []) && !conflictsBusy(b, opts.busy ?? [])),
    );
    if (usable.some((b) => b.length === 0)) return [];
    const order = usable.map((_, i) => i).sort((a, b) => usable[a].length - usable[b].length);
    const results: Schedule[] = [];
    const chosen: (Bundle | null)[] = usable.map(() => null);
    const picked: Bundle[] = [];

    const recurse = (depth: number) => {
        if (results.length >= max) return;
        if (depth === order.length) {
            results.push(chosen.map((b) => b as Bundle));
            return;
        }
        const idx = order[depth];
        for (const b of usable[idx]) {
            if (picked.some((p) => meetingsConflict(p.sections, b.sections))) continue;
            chosen[idx] = b;
            picked.push(b);
            recurse(depth + 1);
            picked.pop();
            chosen[idx] = null;
            if (results.length >= max) return;
        }
    };
    recurse(0);
    return results;
};

export interface Preferences {
    /** Weights, 0 disables the component */
    wRating: number;
    wDaysOff: number;
    wTimeWindow: number;
    wGaps: number;
    wWalking: number;
    /** Minutes since midnight */
    earliestStart: number;
    latestEnd: number;
}

export const DEFAULT_PREFERENCES: Preferences = {
    wRating: 3, wDaysOff: 2, wTimeWindow: 2, wGaps: 1, wWalking: 1,
    earliestStart: 9 * 60, latestEnd: 17 * 60,
};

/** Instructor name -> RateMyProfessors average rating (0-5), or null when unknown. */
export type Ratings = Record<string, number | null | undefined>;

const weekMeetings = (schedule: Schedule) => {
    const out: { day: DayCode; start: number; end: number; building: string }[] = [];
    for (const b of schedule) for (const s of b.sections) for (const m of s.meetings) {
        if (m.online || m.start === null || m.end === null) continue;
        for (const d of m.days) out.push({ day: d, start: m.start, end: m.end, building: m.building });
    }
    return out;
};

const walkCache = new Map<string, number | null>();
const cachedWalk = (from: string, to: string): number | null => {
    const key = `${from}\u0000${to}`;
    if (walkCache.has(key)) return walkCache.get(key) as number | null;
    const w = walkMinutes(from, to);
    walkCache.set(key, w);
    return w;
};

/** Back-to-back transitions (gap <= 15 min) between buildings that are more than the gap apart on foot. */
export const walkingProblems = (schedule: Schedule, maxGap = 15): { day: DayCode; from: string; to: string; gap: number; walk: number }[] => {
    const byDay = new Map<DayCode, ReturnType<typeof weekMeetings>>();
    for (const m of weekMeetings(schedule)) byDay.set(m.day, [...(byDay.get(m.day) ?? []), m]);
    const out: { day: DayCode; from: string; to: string; gap: number; walk: number }[] = [];
    for (const [day, list] of byDay) {
        list.sort((a, b) => a.start - b.start);
        for (let i = 0; i + 1 < list.length; i++) {
            const gap = list[i + 1].start - list[i].end;
            if (gap < 0 || gap > maxGap) continue;
            const walk = cachedWalk(list[i].building, list[i + 1].building);
            if (walk !== null && walk > gap) out.push({ day, from: list[i].building, to: list[i + 1].building, gap, walk });
        }
    }
    return out;
};

/** Component scores (each 0..1, higher is better) used by `score`. */
export const scoreComponents = (schedule: Schedule, prefs: Preferences, ratings: Ratings = {}) => {
    const meetings = weekMeetings(schedule);
    const rated = schedule
        .map((b) => ratings[b.primary.instructor])
        .filter((r): r is number => typeof r === 'number');
    const rating = rated.length ? rated.reduce((a, b) => a + b, 0) / rated.length / 5 : 0.6;
    const days = new Set(meetings.map((m) => m.day));
    const weekdays = ['M', 'T', 'W', 'R', 'F'].filter((d) => days.has(d as DayCode)).length;
    const daysOff = (5 - weekdays) / 5;
    const outside = meetings.filter((m) => m.start < prefs.earliestStart || m.end > prefs.latestEnd).length;
    const timeWindow = meetings.length ? 1 - outside / meetings.length : 1;
    let gapTotal = 0;
    const byDay = new Map<DayCode, typeof meetings>();
    for (const m of meetings) byDay.set(m.day, [...(byDay.get(m.day) ?? []), m]);
    for (const list of byDay.values()) {
        list.sort((a, b) => a.start - b.start);
        let end = list[0].end;
        for (const m of list.slice(1)) {
            if (m.start > end) gapTotal += m.start - end;
            end = Math.max(end, m.end);
        }
    }
    const gaps = 1 - Math.min(1, gapTotal / 600);
    const walking = 1 - Math.min(1, walkingProblems(schedule).length / 5);
    return { rating, daysOff, timeWindow, gaps, walking };
};

/** Weighted score 0..100 of a schedule. */
export const score = (schedule: Schedule, prefs: Preferences = DEFAULT_PREFERENCES, ratings: Ratings = {}): number => {
    const c = scoreComponents(schedule, prefs, ratings);
    const total = prefs.wRating + prefs.wDaysOff + prefs.wTimeWindow + prefs.wGaps + prefs.wWalking;
    if (total <= 0) return 0;
    const sum = prefs.wRating * c.rating + prefs.wDaysOff * c.daysOff + prefs.wTimeWindow * c.timeWindow + prefs.wGaps * c.gaps + prefs.wWalking * c.walking;
    return Math.round((sum / total) * 1000) / 10;
};

/** Sorts schedules best-first and keeps the top `keep`. */
export const rankSchedules = (schedules: Schedule[], prefs: Preferences, ratings: Ratings = {}, keep = 100) =>
    schedules
        .map((s) => ({ schedule: s, score: score(s, prefs, ratings) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, keep);

export interface RankedSchedule { schedule: Schedule; score: number }
export interface SearchOptions {
    busy?: Meeting[];
    unavailable?: UnavailableTime[];
    /** How many top schedules to keep (default 100) */
    keep?: number;
    /** Stop after scoring this many conflict-free schedules (default 100_000); Infinity = no limit */
    limit?: number;
    /** Stop after this many milliseconds (default 1000); Infinity = no limit */
    timeBudgetMs?: number;
}
export interface SearchResult {
    /** Best first, at most `keep` entries */
    results: RankedSchedule[];
    /** Number of conflict-free schedules scored */
    examined: number;
    /** True when the whole search space was covered, so `examined` is the exact number of possible schedules */
    exhausted: boolean;
}

/**
 * Searches the conflict-free schedules and keeps only the best `keep`, scoring each as it is found, so the answer
 * does not depend on which courses the depth-first search happens to vary last.
 */
export const bestSchedules = (bundlesPerCourse: Bundle[][], prefs: Preferences, ratings: Ratings = {}, opts: SearchOptions = {}): SearchResult => {
    const keep = opts.keep ?? 100;
    const limit = opts.limit ?? 100_000;
    const budget = opts.timeBudgetMs ?? 1000;
    const empty: SearchResult = { results: [], examined: 0, exhausted: true };
    if (bundlesPerCourse.length === 0 || bundlesPerCourse.some((b) => b.length === 0)) return empty;
    const usable = bundlesPerCourse.map((list) =>
        list.filter((b) => !hitsUnavailable(b, opts.unavailable ?? []) && !conflictsBusy(b, opts.busy ?? [])),
    );
    if (usable.some((b) => b.length === 0)) return empty;
    const order = usable.map((_, i) => i).sort((a, b) => usable[a].length - usable[b].length);
    // Most promising bundles first (stable for ties).
    const ranked = usable.map((list) =>
        list.map((b) => ({ b, s: score([b], prefs, ratings) })).sort((x, y) => y.s - x.s).map((x) => x.b),
    );
    const chosen: (Bundle | null)[] = usable.map(() => null);
    const picked: Bundle[] = [];
    const top: RankedSchedule[] = [];
    const start = Date.now();
    let examined = 0;
    let nodes = 0;
    let stopped = false;

    const consider = (schedule: Schedule) => {
        const sc = score(schedule, prefs, ratings);
        examined++;
        if (keep <= 0) return;
        if (top.length >= keep && sc <= top[top.length - 1].score) return;
        // Insert after any equal scores so earlier discoveries win ties.
        let lo = 0, hi = top.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (top[mid].score >= sc) lo = mid + 1; else hi = mid;
        }
        top.splice(lo, 0, { schedule, score: sc });
        if (top.length > keep) top.pop();
    };

    const recurse = (depth: number) => {
        if (stopped) return;
        if ((++nodes & 1023) === 0 && Date.now() - start > budget) { stopped = true; return; }
        if (depth === order.length) {
            if (examined >= limit) { stopped = true; return; }
            consider(chosen.map((b) => b as Bundle));
            return;
        }
        const idx = order[depth];
        for (const b of ranked[idx]) {
            if (picked.some((p) => meetingsConflict(p.sections, b.sections))) continue;
            chosen[idx] = b;
            picked.push(b);
            recurse(depth + 1);
            picked.pop();
            chosen[idx] = null;
            if (stopped) return;
        }
    };
    recurse(0);
    return { results: top, examined, exhausted: !stopped };
};

/** Convenience: sections of a course list -> bundles. */
export const bundlesForCourses = (courses: Course[], sections: Record<string, Section[]>, opts: BundleOptions): Bundle[][] =>
    courses.map((c) => buildBundles(sections[courseKey(c)] ?? [], optionsFor(c, sections[courseKey(c)], opts)));

/** Why a planner entry has no way to take it (null when it has at least one), topic-aware. */
export const explainCourse = (course: Course, sections: Record<string, Section[]>, opts: BundleOptions): string | null =>
    explainNoBundles(sections[courseKey(course)], optionsFor(course, sections[courseKey(course)], opts));
