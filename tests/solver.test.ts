import { describe, expect, it } from 'vitest';
import { loadFixture } from './helpers';
import { parseSections } from '../src/shared/carleton/parseSearchResults';
import {
    DEFAULT_PREFERENCES, bestSchedules, buildBundles, bundlesForCourses, explainCourse, explainNoBundles, generateSchedules, isPrimary, isTopicsCourse,
    rankSchedules, score, topicsOf, walkingProblems,
} from '../src/shared/solver';
import { DayCode, Section } from '../src/shared/types';

const all = parseSections(loadFixture('search-results.html'));
const comp = all.filter((s) => s.subject === 'COMP');
const chem = all.filter((s) => s.subject === 'CHEM');

describe('buildBundles', () => {
    it('pairs lectures with their linked tutorials', () => {
        const b = buildBundles(comp);
        expect(b.map((x) => x.sections.map((s) => s.crn).join('+'))).toEqual(['11068+11069', '11068+11070', '11071+11072']);
    });
    it('drops full sections when openOnly', () => {
        const b = buildBundles(comp, { openOnly: true });
        expect(b.map((x) => x.sections.map((s) => s.crn).join('+'))).toEqual(['11068+11069', '11071+11072']);
    });
    it('honours excluded sections', () => {
        const b = buildBundles(comp, { excluded: new Set(['11069', '11070']) });
        expect(b.map((x) => x.primary.crn)).toEqual(['11071']);
    });
    it('honours locked sections', () => {
        const b = buildBundles(comp, { locked: new Set(['11070']) });
        expect(b.map((x) => x.sections.map((s) => s.crn).join('+'))).toEqual(['11068+11070']);
    });
    it('builds multi-component bundles (ATU AND lab) and respects waitlist-open status', () => {
        const b = buildBundles(chem);
        expect(b.map((x) => x.sections.map((s) => s.crn).join('+'))).toEqual(['11080+11081+11082', '11080+11081+11083']);
        expect(buildBundles(chem, { openOnly: true })).toHaveLength(0); // lecture is "Waitlist Open"
    });
    it('treats credit-bearing sections and unlinked sections as primary', () => {
        expect(isPrimary(comp[0])).toBe(true);
        expect(isPrimary(comp[1])).toBe(false);
        expect(isPrimary({ ...comp[1], requirements: [] })).toBe(true);
    });
});

const mk = (crn: string, subject: string, days: Section['meetings'][0]['days'], start: number, end: number, building = 'Mackenzie Building'): Section => ({
    crn, subject, number: '1000', section: 'A', title: subject, credits: 0.5, scheduleType: 'Lecture', status: 'Open', instructor: crn,
    requirements: [],
    meetings: [{ days, start, end, building, room: '1', startDate: '2027-01-06', endDate: '2027-04-09', online: false }],
});

describe('generateSchedules', () => {
    const a1 = mk('1', 'AAAA', ['M'], 600, 690);
    const a2 = mk('2', 'AAAA', ['T'], 600, 690);
    const b1 = mk('3', 'BBBB', ['M'], 660, 750); // conflicts with a1
    const b2 = mk('4', 'BBBB', ['W'], 660, 750);
    const bundles = [buildBundles([a1, a2]), buildBundles([b1, b2])];

    it('returns only conflict-free combinations', () => {
        const res = generateSchedules(bundles);
        const ids = res.map((s) => s.map((b) => b.primary.crn).join(','));
        expect(ids.sort()).toEqual(['1,4', '2,3', '2,4']);
    });
    it('applies unavailable times', () => {
        const res = generateSchedules(bundles, { unavailable: [{ day: 'W', start: 600, end: 800 }] });
        expect(res.map((s) => s.map((b) => b.primary.crn).join(','))).toEqual(['2,3']);
    });
    it('treats busy meetings (kept registered classes) as hard constraints', () => {
        const res = generateSchedules(bundles, { busy: a2.meetings });
        expect(res.map((s) => s.map((b) => b.primary.crn).join(','))).toEqual(['1,4']);
    });
    it('caps results', () => {
        expect(generateSchedules(bundles, { max: 1 })).toHaveLength(1);
    });
    it('returns nothing when a course has no valid bundle', () => {
        expect(generateSchedules([buildBundles([a1]), []])).toEqual([]);
    });
});

describe('score and ranking', () => {
    const early = mk('1', 'AAAA', ['M', 'W'], 480, 570);
    const late = mk('2', 'AAAA', ['M', 'W'], 600, 690);
    const prefs = { ...DEFAULT_PREFERENCES, wRating: 0, wDaysOff: 0, wGaps: 0, wWalking: 0, wTimeWindow: 1, earliestStart: 540 };
    it('prefers schedules inside the time window', () => {
        const [e] = generateSchedules([buildBundles([early])]);
        const [l] = generateSchedules([buildBundles([late])]);
        expect(score(l, prefs)).toBeGreaterThan(score(e, prefs));
        const ranked = rankSchedules([e, l], prefs);
        expect(ranked[0].schedule).toBe(l);
    });
    it('prefers better-rated instructors', () => {
        const [e] = generateSchedules([buildBundles([early])]);
        const [l] = generateSchedules([buildBundles([late])]);
        const p = { ...DEFAULT_PREFERENCES, wRating: 1, wDaysOff: 0, wTimeWindow: 0, wGaps: 0, wWalking: 0 };
        expect(score(e, p, { '1': 4.8, '2': 2.0 })).toBeGreaterThan(score(l, p, { '1': 4.8, '2': 2.0 }));
    });
    it('rewards days off', () => {
        const two = mk('1', 'AAAA', ['M', 'W'], 600, 690);
        const four = mk('2', 'AAAA', ['M', 'T', 'W', 'R'], 600, 690);
        const p = { ...DEFAULT_PREFERENCES, wRating: 0, wDaysOff: 1, wTimeWindow: 0, wGaps: 0, wWalking: 0 };
        expect(score(generateSchedules([buildBundles([two])])[0], p)).toBeGreaterThan(score(generateSchedules([buildBundles([four])])[0], p));
    });
});

describe('walking problems', () => {
    it('flags far-apart back-to-back classes', () => {
        const a = mk('1', 'AAAA', ['M'], 600, 685, 'Mackenzie Building');
        const b = mk('2', 'BBBB', ['M'], 690, 770, "St. Patrick's Building");
        const [s] = generateSchedules([buildBundles([a]), buildBundles([b])]);
        const problems = walkingProblems(s);
        expect(problems).toHaveLength(1);
        expect(problems[0]).toMatchObject({ from: 'Mackenzie Building', to: "St. Patrick's Building" });
        expect(problems[0].walk).toBeGreaterThan(5);
    });
    it('ignores the same building and roomy gaps', () => {
        const a = mk('1', 'AAAA', ['M'], 600, 685);
        const b = mk('2', 'BBBB', ['M'], 690, 770);
        expect(walkingProblems(generateSchedules([buildBundles([a]), buildBundles([b])])[0])).toHaveLength(0);
        const c = mk('3', 'CCCC', ['M'], 800, 880, "St. Patrick's Building");
        expect(walkingProblems(generateSchedules([buildBundles([a]), buildBundles([c])])[0])).toHaveLength(0);
    });
});

describe('explainNoBundles', () => {
    const registered = { ...mk('10812', 'CGSC', ['F'], 515, 685), status: 'Already Registered' };
    const full = { ...mk('2', 'AAAA', ['M'], 600, 690), status: 'Full, No Waitlist' };

    it('keeps sections the student is already registered in when only open sections are allowed', () => {
        expect(buildBundles([registered], { openOnly: true })).toHaveLength(1);
        expect(explainNoBundles([registered], { openOnly: true })).toBeNull();
    });

    it('says why a course has no way to take it', () => {
        expect(explainNoBundles(undefined)).toBe('Sections not loaded yet');
        expect(explainNoBundles([])).toBe('No sections found this term');
        expect(explainNoBundles([full], { openOnly: true })).toMatch(/No open sections/);
        expect(explainNoBundles([registered], { excluded: new Set(['10812']) })).toBe('Every section is excluded');
    });
});

describe('special-topics courses (each section is a different class)', () => {
    // COMP 4900 in Winter 2027: every lecture section has its own title.
    const topic = (crn: string, section: string, title: string, day: Section['meetings'][0]['days'][0]) =>
        ({ ...mk(crn, 'COMP', [day], 600, 690), number: '4900', section, title });
    const genAi = topic('11179', 'A', 'Gen AI and Lrg Language Models', 'M');
    const rtos = topic('11181', 'E', 'Real-Time Operating Systems', 'T');
    const graphs = topic('11182', 'H', 'Graph Analytics', 'W');
    const sections = { 'COMP 4900': [genAi, rtos, graphs] };
    const plain = { ...mk('1', 'COMP', ['M'], 600, 690), number: '2404', section: 'A', title: 'Intro to Software Engineering' };
    const plainB = { ...plain, crn: '2', section: 'B' };

    it('detects topics courses by their distinct lecture titles', () => {
        expect(isTopicsCourse(sections['COMP 4900'])).toBe(true);
        expect(topicsOf(sections['COMP 4900'])).toEqual(['Gen AI and Lrg Language Models', 'Graph Analytics', 'Real-Time Operating Systems']);
        expect(isTopicsCourse([plain, plainB])).toBe(false);
    });

    it('asks for a topic, then only uses that topic\'s sections', () => {
        const none = { subject: 'COMP', number: '4900' };
        expect(bundlesForCourses([none], sections, {})[0]).toHaveLength(0);
        expect(explainCourse(none, sections, {})).toBe('Pick a topic');

        const g = { subject: 'COMP', number: '4900', topic: 'Graph Analytics' };
        const [bundles] = bundlesForCourses([g], sections, {});
        expect(bundles.map((b) => b.primary.crn)).toEqual(['11182']);
        expect(explainCourse(g, sections, {})).toBeNull();
    });

    it('plans two topics of the same code as separate courses', () => {
        const courses = [
            { subject: 'COMP', number: '4900', topic: 'Graph Analytics' },
            { subject: 'COMP', number: '4900', topic: 'Real-Time Operating Systems' },
        ];
        const schedules = generateSchedules(bundlesForCourses(courses, sections, {}));
        expect(schedules).toHaveLength(1);
        expect(schedules[0].map((b) => b.primary.crn).sort()).toEqual(['11181', '11182']);
    });

    it('explains a topic that is not offered or is filtered out', () => {
        expect(explainCourse({ subject: 'COMP', number: '4900', topic: 'Advanced OS' }, sections, {})).toBe('This topic is not offered this term');
        expect(explainCourse({ subject: 'COMP', number: '4900', topic: 'Graph Analytics' }, sections, { excluded: new Set(['11182']) }))
            .toBe('Every section is excluded');
    });

    it('leaves ordinary courses free to use any section', () => {
        expect(bundlesForCourses([{ subject: 'COMP', number: '2404' }], { 'COMP 2404': [plain, plainB] }, {})[0]).toHaveLength(2);
    });
});

describe('special-topics locks', () => {
    const mkT = (crn: string, over: Partial<Section> = {}, days: DayCode[] = ['M'], start = 600, end = 690): Section => ({
        crn, subject: 'COMP', number: '4900', section: 'A', title: 'Topic X', credits: 0.5, scheduleType: 'Lecture', status: 'Open',
        instructor: 'X', requirements: [],
        meetings: [{ days, start, end, building: 'Mackenzie Building', room: '1', startDate: '2027-01-06', endDate: '2027-04-09', online: false }],
        ...over,
    });
    const x = mkT('20001', { section: 'A', title: 'Graph Analytics' }, ['M']);
    const y = mkT('20002', { section: 'B', title: 'Gen AI' }, ['T']);
    const sections = { 'COMP 4900': [x, y] };
    const cx = { subject: 'COMP', number: '4900', topic: 'Graph Analytics' };
    const cy = { subject: 'COMP', number: '4900', topic: 'Gen AI' };

    it('locking one section of each topic keeps both entries usable', () => {
        const locked = new Set(['20001', '20002']);
        const b = bundlesForCourses([cx, cy], sections, { locked });
        expect(b.map((l) => l.length)).toEqual([1, 1]);
        expect(b[0][0].sections.map((s) => s.crn)).toContain('20001');
        expect(b[1][0].sections.map((s) => s.crn)).toContain('20002');
        expect(explainCourse(cx, sections, { locked })).toBeNull();
        expect(explainCourse(cy, sections, { locked })).toBeNull();
    });

    it('an unlocked second topic keeps its bundles while the first is locked', () => {
        const b = bundlesForCourses([cx, cy], sections, { locked: new Set(['20001']) });
        expect(b.map((l) => l.length)).toEqual([1, 1]);
    });

    it('a locked tutorial linked only from topic X does not constrain topic Y', () => {
        const lec = (crn: string, title: string, section: string, tutSection: string) =>
            mkT(crn, { title, section, requirements: [{ options: [{ subject: 'COMP', number: '4900', section: tutSection }] }] } as Partial<Section>);
        const tut = (crn: string, section: string, lecSection: string, day: DayCode) =>
            mkT(crn, { section, credits: 0, scheduleType: 'Tutorial', title: 'tut', requirements: [{ options: [{ subject: 'COMP', number: '4900', section: lecSection }] }] } as Partial<Section>, [day]);
        const secs = [lec('1', 'Graph Analytics', 'A', 'A1'), tut('2', 'A1', 'A', 'W'), lec('3', 'Gen AI', 'B', 'B1'), tut('4', 'B1', 'B', 'R')];
        const b = bundlesForCourses([cx, cy], { 'COMP 4900': secs }, { locked: new Set(['2']) });
        expect(b.map((l) => l.length)).toEqual([1, 1]);
        expect(explainCourse(cy, { 'COMP 4900': secs }, { locked: new Set(['2']) })).toBeNull();
    });

    it('a relevant locked section that is excluded yields no bundles and a reason', () => {
        const opts = { locked: new Set(['20001']), excluded: new Set(['20001']) };
        expect(bundlesForCourses([cx], sections, opts)[0]).toHaveLength(0);
        expect(explainCourse(cx, sections, opts)).not.toBeNull();
        expect(bundlesForCourses([cy], sections, opts)[0]).toHaveLength(1);
    });

    it('explainNoBundles is null exactly when bundles exist', () => {
        const closed = mkT('20003', { section: 'C', title: 'Graph Analytics', status: 'Full, No Waitlist' }, ['W']);
        const s = [x, y, closed];
        for (const topic of [undefined, 'Graph Analytics', 'Gen AI']) {
            for (const locked of [[], ['20001'], ['20002'], ['20001', '20002'], ['20003']]) {
                for (const openOnly of [false, true]) {
                    for (const excluded of [[], ['20001'], ['20002']]) {
                        const o = { topic, locked: new Set(locked), openOnly, excluded: new Set(excluded) };
                        expect(explainNoBundles(s, o) === null).toBe(buildBundles(s, o).length > 0);
                    }
                }
            }
        }
    });
});

describe('bestSchedules', () => {
    const mk2 = (crn: string, subject: string, days: DayCode[], start: number, instructor = crn): Section => ({
        crn, subject, number: '1000', section: crn, title: subject, credits: 0.5, scheduleType: 'Lecture', status: 'Open', instructor,
        requirements: [],
        meetings: [{ days, start, end: start + 80, building: 'Mackenzie Building', room: '1', startDate: '2027-01-06', endDate: '2027-04-09', online: false }],
    });
    const days: DayCode[] = ['M', 'T', 'W', 'R', 'F'];
    const courses5 = ['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE'].map((subj, ci) =>
        Array.from({ length: 10 }, (_, k) => mk2(`${ci}${k}`, subj, [days[k % 5]], 480 + (ci * 2 + Math.floor(k / 5)) * 90)));
    const bundles5 = courses5.map((c) => buildBundles(c));
    const ratings: Record<string, number> = {};
    courses5.flat().forEach((s) => (ratings[s.instructor] = 2));
    ratings['09'] = 5;
    const inf = { limit: Infinity, timeBudgetMs: Infinity };

    const a1 = mk('1', 'AAAA', ['M'], 600, 690);
    const a2 = mk('2', 'AAAA', ['T'], 600, 690);
    const b1 = mk('3', 'BBBB', ['M'], 660, 750);
    const b2 = mk('4', 'BBBB', ['W'], 660, 750);
    const small = [buildBundles([a1, a2]), buildBundles([b1, b2])];

    it('finds the true best of 100,000 schedules', () => {
        const r = bestSchedules(bundles5, DEFAULT_PREFERENCES, ratings, inf);
        expect(r.examined).toBe(100000);
        expect(r.exhausted).toBe(true);
        const best = rankSchedules(generateSchedules(bundles5, { max: 1e9 }), DEFAULT_PREFERENCES, ratings, 1)[0];
        expect(r.results[0].score).toBe(best.score);
        expect(r.results[0].schedule[0].primary.crn).toBe('09');
    });
    it('matches generate + rank on a small case', () => {
        const r = bestSchedules(small, DEFAULT_PREFERENCES);
        const expected = rankSchedules(generateSchedules(small), DEFAULT_PREFERENCES);
        expect(r.results.map((x) => x.score)).toEqual(expected.map((x) => x.score));
        expect(r.examined).toBe(3);
    });
    it('stops at the limit', () => {
        const r = bestSchedules(bundles5, DEFAULT_PREFERENCES, ratings, { limit: 10, timeBudgetMs: Infinity });
        expect(r.examined).toBe(10);
        expect(r.exhausted).toBe(false);
        expect(r.results.length).toBeLessThanOrEqual(10);
    });
    it('reports exhausted when the space holds exactly `limit` schedules', () => {
        const a = bestSchedules(bundles5, DEFAULT_PREFERENCES, ratings, { timeBudgetMs: Infinity });
        expect([a.examined, a.exhausted]).toEqual([100000, true]);
        const b = bestSchedules(bundles5, DEFAULT_PREFERENCES, ratings, { limit: 99_999, timeBudgetMs: Infinity });
        expect([b.examined, b.exhausted]).toEqual([99999, false]);
    });
    it('keeps only the top N, sorted descending', () => {
        const r = bestSchedules(bundles5, DEFAULT_PREFERENCES, ratings, { keep: 3, ...inf });
        expect(r.results).toHaveLength(3);
        const sc = r.results.map((x) => x.score);
        expect(sc).toEqual([...sc].sort((p, q) => q - p));
    });
    it('respects busy and unavailable', () => {
        const ids = (r: ReturnType<typeof bestSchedules>) => r.results.map((x) => x.schedule.map((b) => b.primary.crn).join(',')).sort();
        expect(ids(bestSchedules(small, DEFAULT_PREFERENCES, {}, { unavailable: [{ day: 'W', start: 600, end: 800 }] }))).toEqual(['2,3']);
        expect(ids(bestSchedules(small, DEFAULT_PREFERENCES, {}, { busy: a2.meetings }))).toEqual(['1,4']);
    });
    it('returns an empty exhausted result when a course has no bundles', () => {
        expect(bestSchedules([buildBundles([a1]), []], DEFAULT_PREFERENCES)).toEqual({ results: [], examined: 0, exhausted: true });
        expect(bestSchedules([], DEFAULT_PREFERENCES)).toEqual({ results: [], examined: 0, exhausted: true });
    });
    it('orders each schedule like bundlesPerCourse', () => {
        const r = bestSchedules(bundles5, DEFAULT_PREFERENCES, ratings, { limit: 50, timeBudgetMs: Infinity });
        for (const { schedule } of r.results) schedule.forEach((b, i) => expect(b.course).toBe(bundles5[i][0].course));
    });
});
