import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { CourseList } from './CourseList';
import { Preferences } from './Preferences';
import { ResultsBrowser } from './ResultsBrowser';
import {
    DEFAULT_PREFERENCES, Preferences as Prefs, Ratings, Schedule, bestSchedules, bundlesForCourses, explainCourse, isTopicsCourse, topicsOf,
} from '../shared/solver';
import { EMPTY_PLANNER, PlannerState, getPlanner, getRegisteredSchedule, getValue, setPlanner, setRegisteredSchedule, setValue } from '../shared/storage';
import { Course, Section, courseKey, plannerKey } from '../shared/types';
import { colorFor } from '../components/WeekGrid';
import { addCourseTo, addRegistered, applyRegisteredTopics, busyFromRegistered, createEchoFilter, mergeFetched } from './plannerState';
import { RelayResponse, loadDetailSchedule, loadSections, sendRelay } from '../shared/relay';
import { defaultTerm, getAcademicTerm, isTermCode, termName as nameOfTerm } from '../shared/academicDates';
import { termOptions, useCentralTerms } from './terms';
import { downloadText, sectionsToIcs } from '../shared/ics';

const CENTRAL_URL = 'https://central.carleton.ca/prod/twbkwbis.P_GenMenu?name=bmenu.P_MainMnu';

type Progress = { label: string; done: number; total: number } | null;

type Notice = { kind: 'warn' | 'info'; text: string; openCentral?: boolean } | null;

/** Resolves the dark-mode preference shared with the popup (themePreference). */
const useDark = () => {
    const [dark, setDark] = useState(window.matchMedia('(prefers-color-scheme: dark)').matches);
    useEffect(() => {
        getValue<string | null>('themePreference', null).then((t) => { if (t) setDark(t === 'dark'); });
    }, []);
    useEffect(() => { document.documentElement.classList.toggle('dark', dark); }, [dark]);
    return dark;
};

const fetchRating = (prof: string): Promise<number | null> =>
    new Promise((resolve) => {
        try {
            chrome.runtime.sendMessage({ action: 'fetchRating', prof }, (res) => {
                const v = res && Number(res.avgRating);
                resolve(chrome.runtime.lastError || !Number.isFinite(v) ? null : (v as number));
            });
        } catch {
            resolve(null);
        }
    });

export function Planner() {
    const dark = useDark();
    const centralTerms = useCentralTerms();
    // Opened from a Carleton Central page (e.g. the worksheet), the planner starts on that page's term. Otherwise it
    // starts on the first term that has not ended, once Central's term list has been read.
    const asked = useRef(new URLSearchParams(window.location.search).get('term'));
    const pinned = useRef(isTermCode(asked.current));
    const [term, setTermState] = useState(() => (isTermCode(asked.current) ? asked.current : defaultTerm(centralTerms.codes)));
    const setTerm = (code: string) => {
        pinned.current = true;
        setTermState(code);
    };
    useEffect(() => {
        if (centralTerms.ready && !pinned.current) {
            pinned.current = true;
            setTermState(defaultTerm(centralTerms.codes));
        }
    }, [centralTerms]);
    // An already open planner switches term when asked to show another one.
    useEffect(() => {
        if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;
        const onMessage = (msg: { action?: string; term?: string }) => {
            if (msg?.action === 'plannerShowTerm' && isTermCode(msg.term)) setTerm(msg.term);
        };
        chrome.runtime.onMessage.addListener(onMessage);
        return () => chrome.runtime.onMessage.removeListener(onMessage);
    }, []);
    // Keep ?term= in step with the selected term, so a reload stays on the term the user picked.
    useEffect(() => {
        const url = new URL(window.location.href);
        if (url.searchParams.get('term') === term) return;
        url.searchParams.set('term', term);
        window.history.replaceState(null, '', url);
    }, [term]);
    const [planner, setPlannerState] = useState<PlannerState>(EMPTY_PLANNER);
    const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFERENCES);
    const [avoidMine, setAvoidMine] = useState(false);
    const [ratings, setRatings] = useState<Ratings>({});
    const [progress, setProgress] = useState<Progress>(null);
    const busy = progress !== null;
    const [notice, setNotice] = useState<Notice>(null);
    const [index, setIndex] = useState(0);
    const [mine, setMine] = useState<Section[]>([]);
    const loaded = useRef(false);
    const plannerRef = useRef<PlannerState>(EMPTY_PLANNER);
    const echoes = useRef(createEchoFilter());
    const termRef = useRef(term);
    termRef.current = term;

    // Load persisted state when the term changes.
    useEffect(() => {
        loaded.current = false;
        let stale = false;
        Promise.all([getPlanner(term), getValue<Prefs>('planner:prefs', DEFAULT_PREFERENCES), getRegisteredSchedule(term), getValue<boolean>('planner:avoidMine', false)]).then(([p, pr, m, a]) => {
            if (stale) return;
            plannerRef.current = p;
            setPlannerState(p);
            setPrefs({ ...DEFAULT_PREFERENCES, ...pr });
            setMine(m);
            setAvoidMine(a);
            loaded.current = true;
            setIndex(0);
        });
        return () => { stale = true; };
    }, [term]);

    // Pick up changes made elsewhere (e.g. "+ Planner" on the search page) instead of overwriting them later.
    useEffect(() => {
        if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
        const key = `planner:${term}`;
        const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
            if (area !== 'local' || !changes[key]) return;
            const next = { ...EMPTY_PLANNER, ...(changes[key].newValue as Partial<PlannerState>) };
            if (echoes.current.isEcho(JSON.stringify(next))) return;
            if (JSON.stringify({ ...EMPTY_PLANNER, ...plannerRef.current }) === JSON.stringify(next)) return;
            plannerRef.current = next;
            setPlannerState(next);
        };
        chrome.storage.onChanged.addListener(onChange);
        return () => chrome.storage.onChanged.removeListener(onChange);
    }, [term]);

    const update = useCallback((change: PlannerState | ((prev: PlannerState) => PlannerState)) => {
        const next = typeof change === 'function' ? change(plannerRef.current) : change;
        plannerRef.current = next;
        setPlannerState(next);
        if (loaded.current) {
            echoes.current.record(JSON.stringify({ ...EMPTY_PLANNER, ...next }));
            setPlanner(termRef.current, next);
        }
    }, []);

    /** Applies a change to the latest state, or, if the user has switched term since `startTerm`, to that term's storage. */
    const applyTo = async (startTerm: string, updater: (prev: PlannerState) => PlannerState) => {
        if (termRef.current === startTerm) {
            update(updater);
            return;
        }
        await setPlanner(startTerm, updater(await getPlanner(startTerm)));
    };

    const updatePrefs = (p: Prefs) => { setPrefs(p); setValue('planner:prefs', p); };
    const updateAvoid = (v: boolean) => { setAvoidMine(v); setValue('planner:avoidMine', v); };

    const showError = (res: RelayResponse<unknown>) => {
        if (res.ok) return;
        setNotice({
            kind: 'warn',
            text: res.code === 'no-central-tab' || res.code === 'not-logged-in'
                ? 'Open Carleton Central in a tab and log in, then try again. This extension never logs in for you.'
                : res.error,
            openCentral: res.code === 'no-central-tab' || res.code === 'not-logged-in',
        });
    };

    /** Fetches sections for several courses one after another, reporting progress. Returns only what it fetched. */
    const fetchMany = async (forTerm: string, entries: Course[]): Promise<Record<string, Section[]>> => {
        // Topic entries of the same course share one section list, so fetch each course code once.
        const courses = entries.filter((c, i) => entries.findIndex((o) => courseKey(o) === courseKey(c)) === i);
        const fetched: Record<string, Section[]> = {};
        for (let i = 0; i < courses.length; i++) {
            setProgress({ label: `Loading ${courseKey(courses[i])} from Carleton Central`, done: i, total: courses.length });
            const res = await loadSections(forTerm, courses[i]);
            if (!res.ok) {
                showError(res);
                // Logged out: stop here rather than hitting Central again for every remaining course.
                if (res.code === 'not-logged-in' || res.code === 'no-central-tab' || res.code === 'blocked') break;
                continue;
            }
            if (res.data.length === 0) {
                setNotice({ kind: 'warn', text: `No sections found for ${courseKey(courses[i])} in this term.` });
            }
            fetched[courseKey(courses[i])] = res.data;
        }
        return fetched;
    };

    const addCourse = async (course: Course) => {
        if (plannerRef.current.courses.some((c) => plannerKey(c) === plannerKey(course))) return;
        const startTerm = term;
        setNotice(null);
        await applyTo(startTerm, (prev) => addCourseTo(prev, course));
        try {
            const fetched = await fetchMany(startTerm, [course]);
            await applyTo(startTerm, (prev) => mergeFetched(prev, fetched));
        } finally {
            setProgress(null);
        }
    };

    const removeCourse = (course: Course) => update((prev) => {
        const courses = prev.courses.filter((c) => plannerKey(c) !== plannerKey(course));
        const sections = { ...prev.sections };
        // Keep the shared section list while another topic of the same course is still planned.
        if (!courses.some((c) => courseKey(c) === courseKey(course))) delete sections[courseKey(course)];
        return { ...prev, courses, sections };
    });

    /** Replaces a topics-course entry with one entry per chosen topic (e.g. COMP 4900 - Graph Analytics). */
    const chooseTopics = (course: Course, topics: string[]) => {
        if (!topics.length) return;
        update((prev) => {
            const at = prev.courses.findIndex((c) => plannerKey(c) === plannerKey(course));
            if (at < 0) return prev;
            const picked = topics
                .map((topic) => ({ subject: course.subject, number: course.number, topic }))
                .filter((c) => !prev.courses.some((o) => plannerKey(o) === plannerKey(c)));
            const courses = [...prev.courses];
            courses.splice(at, 1, ...picked);
            return { ...prev, courses };
        });
    };

    const refreshAll = async () => {
        const startTerm = term;
        setNotice(null);
        try {
            const fetched = await fetchMany(startTerm, plannerRef.current.courses);
            await applyTo(startTerm, (prev) => mergeFetched(prev, fetched));
        } finally {
            setProgress(null);
        }
    };

    const importMine = async () => {
        const startTerm = term;
        setNotice(null);
        setProgress({ label: 'Reading your registered classes', done: 0, total: 1 });
        try {
            const res = await loadDetailSchedule(startTerm);
            if (!res.ok) {
                showError(res);
                return;
            }
            const registered = res.data;
            await setRegisteredSchedule(startTerm, registered);
            if (termRef.current === startTerm) setMine(registered);
            // Add each registered course to the list (with all its sections) and lock the sections already held,
            // so schedules are built around the current registration.
            const before = termRef.current === startTerm ? plannerRef.current : await getPlanner(startTerm);
            const withReg = addRegistered(before, registered);
            const added = withReg.courses.filter((c) => !before.courses.some((o) => courseKey(o) === courseKey(c))).map(courseKey);
            await applyTo(startTerm, (prev) => addRegistered(prev, registered));
            const latest = termRef.current === startTerm ? plannerRef.current : await getPlanner(startTerm);
            const fetched = await fetchMany(startTerm, latest.courses.filter((c) => !latest.sections[courseKey(c)]));
            await applyTo(startTerm, (prev) => applyRegisteredTopics(mergeFetched(prev, fetched), registered));
            setNotice({
                kind: 'info',
                text: registered.length
                    ? `Imported ${registered.length} registered section(s)${added.length ? `; added ${Array.from(new Set(added)).join(', ')}` : ''}. Their sections are locked; unlock one to look for alternatives.`
                    : 'No registered classes found for this term.',
            });
        } finally {
            setProgress(null);
        }
    };

    const lockedSet = useMemo(() => new Set(planner.locked), [planner.locked]);
    const excludedSet = useMemo(() => new Set(planner.excluded), [planner.excluded]);
    const toggle = (list: string[], crn: string) => (list.includes(crn) ? list.filter((c) => c !== crn) : [...list, crn]);

    const bundles = useMemo(
        () => bundlesForCourses(planner.courses, planner.sections, { openOnly: planner.openOnly, excluded: excludedSet, locked: lockedSet }),
        [planner.courses, planner.sections, planner.openOnly, excludedSet, lockedSet],
    );
    const counts = useMemo(() => Object.fromEntries(planner.courses.map((c, i) => [plannerKey(c), bundles[i].length])), [planner.courses, bundles]);
    const reasons = useMemo(
        () => Object.fromEntries(planner.courses.map((c) => [
            plannerKey(c),
            explainCourse(c, planner.sections, { openOnly: planner.openOnly, excluded: excludedSet, locked: lockedSet }),
        ])),
        [planner.courses, planner.sections, planner.openOnly, excludedSet, lockedSet],
    );
    const blocking = planner.courses.map(plannerKey).filter((k) => reasons[k]);
    /** Topics offered for entries that still need one picked (topics already planned are left out). */
    const topicChoices = useMemo(() => Object.fromEntries(planner.courses
        .filter((c) => !c.topic && isTopicsCourse(planner.sections[courseKey(c)]))
        .map((c) => [plannerKey(c), topicsOf(planner.sections[courseKey(c)])
            .filter((t) => !planner.courses.some((o) => courseKey(o) === courseKey(c) && o.topic === t))])),
    [planner.courses, planner.sections]);

    // Courses saved without sections (e.g. Central was not open when they were added) are fetched once on load.
    const retried = useRef<string>('');
    useEffect(() => {
        const missing = planner.courses.filter((c) => !planner.sections[courseKey(c)]);
        if (!loaded.current || busy || !missing.length || retried.current === term) return;
        retried.current = term;
        const startTerm = term;
        (async () => {
            try {
                const fetched = await fetchMany(startTerm, missing);
                await applyTo(startTerm, (prev) => mergeFetched(prev, fetched));
            } finally {
                setProgress(null);
            }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [planner, term, busy]);

    // Fetch RMP ratings for instructors of candidate primary sections.
    useEffect(() => {
        const names = new Set<string>();
        bundles.forEach((list) => list.forEach((b) => b.primary.instructor && names.add(b.primary.instructor)));
        const todo = Array.from(names).filter((n) => !(n in ratings));
        if (!todo.length) return;
        let cancelled = false;
        (async () => {
            let batch: Ratings = {};
            let count = 0;
            const flush = () => {
                if (!count) return;
                const out = batch;
                batch = {};
                count = 0;
                setRatings((prev) => ({ ...prev, ...out }));
            };
            for (const n of todo) {
                const r = await fetchRating(n);
                batch[n] = r;
                count++;
                if (cancelled) { flush(); return; }
                if (count >= 5) flush();
            }
            flush();
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [bundles]);

    const busyMeetings = useMemo(() => (avoidMine ? busyFromRegistered(mine, planner.courses) : []), [avoidMine, mine, planner.courses]);
    const deferredPrefs = useDeferredValue(prefs);
    const deferredRatings = useDeferredValue(ratings);
    const search = useMemo(
        () => (planner.courses.length
            ? bestSchedules(bundles, deferredPrefs, deferredRatings, { unavailable: planner.unavailable as never, busy: busyMeetings, keep: 100 })
            : { results: [], examined: 0, exhausted: true }),
        [bundles, deferredPrefs, deferredRatings, planner.unavailable, planner.courses.length, busyMeetings],
    );
    const { results, examined, exhausted } = search;
    useEffect(() => { setIndex(0); }, [results.length, planner.courses.length]);

    const current = results[index];
    const crnsOf = (s: Schedule) => s.flatMap((b) => b.sections.map((x) => x.crn));

    const copyCrns = async () => {
        if (!current) return;
        await navigator.clipboard.writeText(crnsOf(current.schedule).join(', '));
        setNotice({ kind: 'info', text: 'CRNs copied.' });
    };
    const exportIcs = () => {
        if (!current) return;
        const academic = getAcademicTerm(term);
        const res = sectionsToIcs(current.schedule.flatMap((b) => b.sections), { term, academic, calendarName: `Plan ${academic?.name ?? term}` });
        downloadText(`carleton-plan-${term}.ics`, res.ics);
        setNotice({ kind: 'info', text: `Exported ${res.eventCount} event(s).${res.noAcademicDates ? ' No academic calendar for this term, so breaks were not excluded.' : ''}` });
    };
    const sendToWorksheet = async () => {
        if (!current) return;
        const crns = crnsOf(current.schedule);
        if (!window.confirm(`Open the Carleton Central worksheet with these ${crns.length} CRNs ticked?\n\n${crns.join(', ')}\n\nNothing is registered. You still choose Save As on the worksheet yourself.`)) return;
        const res = await sendRelay({ op: 'addToWorksheet', term, crns });
        if (res.ok) setNotice({ kind: 'info', text: 'Worksheet opened in your Carleton Central tab. Review it and use Save As there; nothing was registered.' });
        else showError(res);
    };

    const colors = useMemo(() => {
        const keys = Array.from(new Set(planner.courses.map(courseKey)));
        return Object.fromEntries(keys.map((k) => [k, colorFor(k, keys)]));
    }, [planner.courses]);
    const onLock = useCallback((s: Section) => update((prev) => ({ ...prev, locked: toggle(prev.locked, s.crn), excluded: prev.excluded.filter((c) => c !== s.crn) })), [update]);
    const onExclude = useCallback((s: Section) => update((prev) => ({ ...prev, excluded: toggle(prev.excluded, s.crn), locked: prev.locked.filter((c) => c !== s.crn) })), [update]);
    const onInclude = useCallback((crn: string) => update((prev) => ({ ...prev, excluded: prev.excluded.filter((c) => c !== crn) })), [update]);
    const excludedSections = useMemo(() => {
        const byCrn = new Map(Object.values(planner.sections).flat().map((s) => [s.crn, s]));
        return planner.excluded.map((crn) => byCrn.get(crn) ?? { crn });
    }, [planner.excluded, planner.sections]);
    const termName = nameOfTerm(term);
    const termCodes = termOptions(centralTerms.codes, term);

    return (
        <div className="app">
            <header className="bar">
                <div className="brand">
                    <span className="wordmark">Planner</span>
                    <span className="org">Carleton Central+</span>
                </div>
                <select className="term" value={term} onChange={(e) => setTerm(e.target.value)} aria-label="Term" disabled={busy}>
                    {termCodes.map((code) => <option key={code} value={code}>{nameOfTerm(code)}</option>)}
                </select>
                <button onClick={importMine} disabled={busy} title="Import my registered classes">
                    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v8m0 0l-3-3m3 3l3-3M3 12.5v1h10v-1" /></svg>
                    <span className="import-label">Import registered classes</span>
                </button>
            </header>

            <aside className="side">
                <CourseList
                    courses={planner.courses}
                    colors={colors}
                    counts={counts}
                    reasons={reasons}
                    topicChoices={topicChoices}
                    onChooseTopics={chooseTopics}
                    busy={busy}
                    pinned={planner.locked.length + planner.excluded.length}
                    onAdd={addCourse}
                    onRemove={removeCourse}
                    onRefresh={refreshAll}
                    onResetPins={() => update((prev) => ({ ...prev, locked: [], excluded: [] }))}
                    excluded={excludedSections}
                    onInclude={onInclude}
                />
                <Preferences prefs={prefs} onPrefs={updatePrefs} planner={planner} onPlanner={update} avoidMine={avoidMine} onAvoidMine={updateAvoid} />
                <p className="side-note">Sections are read from Carleton Central through your logged-in session. Nothing is registered or dropped from this page.</p>
            </aside>

            <main className="stage">
                <div className="stage-inner">
                    {notice && (
                        <div className={`notice ${notice.kind}`} role="status">
                            <p>{notice.text}</p>
                            <div className="notice-actions">
                                {notice.openCentral && <button className="primary" onClick={() => chrome.tabs.create({ url: CENTRAL_URL })}>Open Carleton Central</button>}
                                <button className="quiet icon" onClick={() => setNotice(null)} aria-label="Dismiss">
                                    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                                </button>
                            </div>
                        </div>
                    )}

                    {progress && (
                        <div className="progress" role="status" aria-live="polite">
                            <div className="progress-label">
                                <span className="spinner" aria-hidden="true" />
                                {progress.label}{progress.total > 1 ? ` (${progress.done + 1} of ${progress.total})` : ''}
                            </div>
                            <div className="progress-track">
                                <div
                                    className={`progress-fill ${progress.total <= 1 ? 'indeterminate' : ''}`}
                                    style={progress.total > 1 ? { width: `${((progress.done + 0.5) / progress.total) * 100}%` } : undefined}
                                />
                            </div>
                        </div>
                    )}

                    {planner.courses.length === 0 && !busy && (
                        <div className="empty">
                            <h1>Plan {termName} without the conflicts.</h1>
                            <p>Add the courses you want on the left. Every combination of sections that fits together is ranked by your preferences, with professor ratings included.</p>
                            <button className="primary" onClick={importMine}>Start from my registered classes</button>
                        </div>
                    )}

                    {!busy && planner.courses.length > 0 && results.length === 0 && (
                        <div className="problem-box">
                            {blocking.length
                                ? `No schedule is possible because ${blocking.map((k) => `${k} (${reasons[k]})`).join(', ')}. Fix that course or remove it.`
                                : !exhausted
                                ? 'The search hit its limit before finding a schedule. Remove a course or a constraint and try again.'
                                : 'No conflict-free schedule matches. Unlock some sections, allow full sections, or remove times you can\'t attend.'}
                        </div>
                    )}

                    {current && (
                        <>
                            <div className="head">
                                <div className="stepper">
                                    <h1 aria-live="polite">Schedule {index + 1}<span className="of">of {results.length}</span></h1>
                                    <div className="nav">
                                        <button onClick={() => setIndex(Math.max(0, index - 1))} disabled={index === 0} aria-label="Previous schedule">
                                            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3L5 8l5 5" /></svg>
                                        </button>
                                        <button onClick={() => setIndex(Math.min(results.length - 1, index + 1))} disabled={index >= results.length - 1} aria-label="Next schedule">
                                            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3l5 5-5 5" /></svg>
                                        </button>
                                    </div>
                                </div>
                                <div className="actions">
                                    <button onClick={copyCrns}>Copy CRNs</button>
                                    <button onClick={exportIcs}>Export to calendar</button>
                                    <button className="primary" onClick={sendToWorksheet}>Send to worksheet</button>
                                </div>
                            </div>
                            <p className="summary">
                                {exhausted
                                    ? `${examined} possible ${examined === 1 ? 'schedule' : 'schedules'}, best first. This one scores ${current.score}.`
                                    : `Too many combinations to check them all, so these are the best ${results.length} of the first ${examined} found. This one scores ${current.score}.`}
                            </p>
                            <ResultsBrowser
                                schedule={current.schedule}
                                colors={colors}
                                ratings={ratings}
                                locked={lockedSet}
                                excluded={excludedSet}
                                onLock={onLock}
                                onExclude={onExclude}
                                dark={dark}
                            />
                        </>
                    )}
                </div>
            </main>
        </div>
    );
}
