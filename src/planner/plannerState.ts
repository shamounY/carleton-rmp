/** Pure helpers for planner state transitions (no React, no chrome APIs). */
import { PlannerState } from '../shared/storage';
import { isTopicsCourse, topicsOf } from '../shared/solver';
import { Course, Meeting, Section, courseKey, plannerKey } from '../shared/types';

/**
 * Stores freshly fetched sections on the latest state. Only courses still in the planner keep their sections,
 * so a course removed while the fetch was running does not come back. Everything else is untouched.
 */
export const mergeFetched = (prev: PlannerState, fetched: Record<string, Section[]>): PlannerState => {
    const wanted = new Set(prev.courses.map(courseKey));
    const sections = { ...prev.sections };
    for (const [key, list] of Object.entries(fetched)) {
        if (wanted.has(key)) sections[key] = list;
    }
    return { ...prev, sections };
};

/** Appends a course unless an entry with the same plannerKey already exists. */
export const addCourseTo = (prev: PlannerState, course: Course): PlannerState =>
    prev.courses.some((c) => plannerKey(c) === plannerKey(course)) ? prev : { ...prev, courses: [...prev.courses, course] };

/** Adds registered courses (by courseKey) and locks their CRNs, skipping what is already present. */
export const addRegistered = (prev: PlannerState, registered: Section[]): PlannerState => {
    const courses = [...prev.courses];
    const locked = [...prev.locked];
    for (const s of registered) {
        if (!courses.some((c) => courseKey(c) === courseKey(s))) courses.push({ subject: s.subject, number: s.number });
        if (!locked.includes(s.crn)) locked.push(s.crn);
    }
    return { ...prev, courses, locked };
};

/**
 * For special-topics courses, swaps the plain entry (COMP 4900) for the topics actually held
 * (COMP 4900 - Gen AI and Lrg Language Models), so unlocking a section never swaps in a different class.
 */
export const applyRegisteredTopics = (state: PlannerState, registered: Section[]): PlannerState => {
    let courses = [...state.courses];
    for (const key of Array.from(new Set(registered.map(courseKey)))) {
        const all = state.sections[key];
        if (!isTopicsCourse(all)) continue;
        const offered = topicsOf(all);
        const held = registered
            .filter((s) => courseKey(s) === key)
            .map((s) => all!.find((x) => x.crn === s.crn)?.title)
            .filter((t): t is string => !!t && offered.includes(t));
        if (!held.length) continue;
        const [subject, number] = key.split(' ');
        const at = courses.findIndex((c) => plannerKey(c) === key);
        const add = Array.from(new Set(held))
            .map((topic) => ({ subject, number, topic }))
            .filter((c) => !courses.some((o) => plannerKey(o) === plannerKey(c)));
        if (at >= 0) courses.splice(at, 1, ...add);
        else courses = [...courses, ...add];
    }
    return { ...state, courses };
};

/** Meetings of registered sections whose course is not being planned (planned courses are rebuilt by the solver). */
export const busyFromRegistered = (mine: Section[], courses: Course[]): Meeting[] => {
    const planned = new Set(courses.map(courseKey));
    return mine.filter((s) => !planned.has(courseKey(s))).flatMap((s) => s.meetings);
};

/** Remembers values we persisted so the storage change echo of our own writes can be ignored. */
export const createEchoFilter = (max = 20) => {
    let recorded: string[] = [];
    return {
        record(json: string): void {
            recorded.push(json);
            if (recorded.length > max) recorded = recorded.slice(recorded.length - max);
        },
        /** True when json was recorded; that entry and every older one are forgotten. */
        isEcho(json: string): boolean {
            const at = recorded.indexOf(json);
            if (at < 0) return false;
            recorded = recorded.slice(at + 1);
            return true;
        },
    };
};
