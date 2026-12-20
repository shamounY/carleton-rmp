/** Day codes used across the extension: Monday..Sunday (Banner uses R for Thursday). */
export type DayCode = 'M' | 'T' | 'W' | 'R' | 'F' | 'S' | 'U';

export const DAY_CODES: DayCode[] = ['M', 'T', 'W', 'R', 'F', 'S', 'U'];

/** A single weekly meeting pattern of a section. Times are minutes since midnight. */
export interface Meeting {
    days: DayCode[];
    start: number | null;
    end: number | null;
    building: string;
    room: string;
    /** ISO date (YYYY-MM-DD) */
    startDate: string | null;
    endDate: string | null;
    /** "Class", "Lecture", "Laboratory"... when known */
    type?: string;
    instructors?: string[];
    /** True for online / TBA meetings that have no physical slot */
    online: boolean;
}

/** One alternative inside a "Also Register in" group. */
export interface LinkOption {
    subject: string;
    number: string;
    section: string;
}

/** A group of alternatives; the student needs exactly one of them. Groups are ANDed. */
export interface LinkRequirement {
    options: LinkOption[];
}

export interface Section {
    crn: string;
    subject: string;
    number: string;
    section: string;
    title: string;
    credits: number;
    scheduleType: string;
    status: string;
    instructor: string;
    meetings: Meeting[];
    requirements: LinkRequirement[];
    info?: string;
    term?: string;
}

export interface Course {
    subject: string;
    number: string;
    /**
     * For special-topics courses (e.g. COMP 4900) whose sections are different classes, the section title
     * this entry stands for ("Graph Analytics"). Undefined for ordinary courses.
     */
    topic?: string;
}

export interface Term {
    code: string;
    name: string;
}

/** A calendar event derived from a section meeting (or an exam). */
export interface ScheduleEvent {
    crn: string;
    title: string;
    start: Date;
    end: Date;
    location: string;
}

export const TERMS: Term[] = [
    { code: '202630', name: 'Fall 2026' },
    { code: '202710', name: 'Winter 2027' },
];

/** Stable identifier for a section's course, e.g. "COMP 2404". */
export const courseKey = (s: { subject: string; number: string }) => `${s.subject} ${s.number}`;

/** Identifier of a planner course entry: the course key plus its topic, e.g. "COMP 4900 - Graph Analytics". */
export const plannerKey = (c: Course) => (c.topic ? `${courseKey(c)} - ${c.topic}` : courseKey(c));
