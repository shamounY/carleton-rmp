import { useState } from 'react';
import { Course, Section, courseKey, plannerKey } from '../shared/types';

interface Props {
    courses: Course[];
    /** Grid colour per course code, so list and timetable match */
    colors: Record<string, string>;
    counts: Record<string, number>;
    /** Why a course has no way to take it (keyed like counts) */
    reasons: Record<string, string | null>;
    /** Topics to choose from, for special-topics entries that do not have one yet (keyed like counts) */
    topicChoices: Record<string, string[]>;
    onChooseTopics: (course: Course, topics: string[]) => void;
    busy: boolean;
    /** Number of locked + excluded sections, offered as a reset */
    pinned: number;
    onAdd: (course: Course) => void;
    onRemove: (course: Course) => void;
    onRefresh: () => void;
    onResetPins: () => void;
    /** Excluded sections, each with an Include button. Only a CRN is known when its course's sections are gone. */
    excluded: (Section | { crn: string })[];
    onInclude: (crn: string) => void;
}

/** Parses "comp 2404" / "COMP2404" into a course. */
export const parseCourseInput = (text: string): Course | null => {
    const m = text.trim().toUpperCase().match(/^([A-Z]{3,4})\s*(\d{4}[A-Z]?)$/);
    return m ? { subject: m[1], number: m[2] } : null;
};

/** Checklist for picking which classes of a special-topics course (e.g. COMP 4900) to plan. */
function TopicPicker({ course, topics, onChoose }: { course: Course; topics: string[]; onChoose: Props['onChooseTopics'] }) {
    const [picked, setPicked] = useState<string[]>([]);
    const toggle = (t: string) => setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));
    if (!topics.length) return <div className="muted topics">Every topic offered is already in your list.</div>;
    return (
        <div className="topics">
            <div className="muted">Each section of {course.subject} {course.number} is a different class. Pick the ones you want.</div>
            {topics.map((t) => (
                <label key={t}>
                    <input type="checkbox" checked={picked.includes(t)} onChange={() => toggle(t)} /> {t}
                </label>
            ))}
            <button className="primary" disabled={!picked.length} onClick={() => onChoose(course, picked)}>
                Add {picked.length > 1 ? `${picked.length} topics` : 'topic'}
            </button>
        </div>
    );
}

const Cross = () => (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
);

export function CourseList({ courses, colors, counts, reasons, topicChoices, onChooseTopics, busy, pinned, onAdd, onRemove, onRefresh, onResetPins, excluded, onInclude }: Props) {
    const [text, setText] = useState('');
    const [error, setError] = useState('');
    const add = () => {
        const c = parseCourseInput(text);
        if (!c) {
            setError('Enter a subject and number, like COMP 2404.');
            return;
        }
        setError('');
        setText('');
        onAdd(c);
    };
    return (
        <section className="block courses-block" aria-labelledby="courses-h">
            <div className="block-head">
                <h2 id="courses-h">Courses</h2>
                {courses.length > 0 && <span className="count">{courses.length} planned</span>}
            </div>
            <form className="add" onSubmit={(e) => { e.preventDefault(); add(); }}>
                <input type="text" value={text} placeholder="Add a course, like COMP 2404" onChange={(e) => setText(e.target.value)} aria-label="Course code" aria-invalid={!!error} />
                <button type="submit" className="primary" disabled={busy}>Add</button>
            </form>
            {error && <div className="warn add-error" role="alert">{error}</div>}
            {courses.length === 0 && <p className="empty-hint">Add each course you want to take this term. Sections load from Carleton Central.</p>}
            {courses.length > 0 && (
                <ul className="courses">
                    {courses.map((c) => {
                        const key = plannerKey(c);
                        const reason = reasons[key];
                        return (
                            <li className="course" key={key}>
                                <div className="course-row">
                                    <span className="swatch" style={{ ['--c' as string]: colors[courseKey(c)] }} />
                                    <div>
                                        <span className="course-code">{c.subject} {c.number}</span>
                                        {c.topic && <span className="course-topic">{c.topic}</span>}
                                        {busy && reason === 'Sections not loaded yet'
                                            ? <span className="course-status">Loading sections</span>
                                            : reason
                                            ? <span className="course-status problem">{reason}</span>
                                            : counts[key] !== undefined && <span className="course-status">{counts[key] === 1 ? '1 way to take it' : `${counts[key]} ways to take it`}</span>}
                                    </div>
                                    <button className="quiet icon" onClick={() => onRemove(c)} aria-label={`Remove ${key}`} title="Remove"><Cross /></button>
                                </div>
                                {topicChoices[key] && <TopicPicker course={c} topics={topicChoices[key]} onChoose={onChooseTopics} />}
                            </li>
                        );
                    })}
                </ul>
            )}
            {excluded.length > 0 && (
                <div className="excluded">
                    <h3 id="excluded-h">Excluded sections</h3>
                    <ul aria-labelledby="excluded-h">
                        {excluded.map((s) => (
                            <li key={s.crn}>
                                {'subject' in s ? (
                                    <>
                                        <span className="swatch" style={{ ['--c' as string]: colors[courseKey(s)] }} />
                                        <div style={{ minWidth: 0 }}>
                                            <span className="excluded-code">{s.subject} {s.number} {s.section}<span className="type">{s.scheduleType}</span></span>
                                            <span className="excluded-sub">{s.instructor || 'Instructor TBA'} · CRN {s.crn}</span>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <span className="swatch" />
                                        <span className="excluded-sub">CRN {s.crn}</span>
                                    </>
                                )}
                                <button className="quiet" onClick={() => onInclude(s.crn)} aria-label={`Include CRN ${s.crn}`}>Include</button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {(courses.length > 0 || pinned > 0) && (
                <div className="course-tools">
                    {courses.length > 0 && <button className="quiet" onClick={onRefresh} disabled={busy}>Refresh sections</button>}
                    {pinned > 0 && <button className="quiet" onClick={onResetPins}>Clear {pinned} {pinned === 1 ? 'lock or exclusion' : 'locks and exclusions'}</button>}
                </div>
            )}
        </section>
    );
}
