import { useState } from 'react';
import { Course, plannerKey } from '../shared/types';

interface Props {
    courses: Course[];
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
            <div className="muted">Each section of {course.subject} {course.number} is a different class. Pick the one(s) you want:</div>
            {topics.map((t) => (
                <label className="row" key={t}>
                    <input type="checkbox" checked={picked.includes(t)} onChange={() => toggle(t)} /> {t}
                </label>
            ))}
            <button className="small" disabled={!picked.length} onClick={() => onChoose(course, picked)}>
                Add {picked.length > 1 ? `${picked.length} topics` : 'topic'}
            </button>
        </div>
    );
}

export function CourseList({ courses, counts, reasons, topicChoices, onChooseTopics, busy, pinned, onAdd, onRemove, onRefresh, onResetPins }: Props) {
    const [text, setText] = useState('');
    const [error, setError] = useState('');
    const add = () => {
        const c = parseCourseInput(text);
        if (!c) {
            setError('Use a course like COMP 2404');
            return;
        }
        setError('');
        setText('');
        onAdd(c);
    };
    return (
        <div className="panel">
            <h2>Courses</h2>
            <div className="row">
                <input type="text" value={text} placeholder="COMP 2404" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} size={12} aria-label="Course code" />
                <button onClick={add} disabled={busy}>Add</button>
                <button className="ghost" onClick={onRefresh} disabled={busy || !courses.length}>Refresh sections</button>
                {pinned > 0 && <button className="ghost" onClick={onResetPins}>Clear {pinned} lock(s)/exclude(s)</button>}
            </div>
            {error && <div className="warn">{error}</div>}
            {courses.length === 0 && <div className="muted">Add the courses you want to take this term.</div>}
            {courses.map((c) => {
                const key = plannerKey(c);
                return (
                    <div className="course-entry" key={key}>
                        <div className="course">
                            <span>
                                {c.subject} {c.number}
                                {c.topic && <span className="topic"> {c.topic}</span>}{' '}
                                {busy && reasons[key] === 'Sections not loaded yet'
                                    ? <span className="muted">Loading...</span>
                                    : reasons[key]
                                    ? <span className="warn">{reasons[key]}</span>
                                    : <span className="muted">{counts[key] !== undefined ? `${counts[key]} way(s) to take it` : ''}</span>}
                            </span>
                            <button className="ghost small" onClick={() => onRemove(c)} aria-label={`Remove ${key}`}>Remove</button>
                        </div>
                        {topicChoices[key] && <TopicPicker course={c} topics={topicChoices[key]} onChoose={onChooseTopics} />}
                    </div>
                );
            })}
        </div>
    );
}
