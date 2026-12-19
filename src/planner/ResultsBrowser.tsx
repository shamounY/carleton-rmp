import { useMemo } from 'react';
import { WeekGrid, WEEK_GRID_CSS } from '../components/WeekGrid';
import { sectionsToGridEvents } from '../components/scheduleEvents';
import { Schedule, Ratings, walkingProblems } from '../shared/solver';
import { Section, courseKey } from '../shared/types';

interface Props {
    schedule: Schedule;
    /** Colour per course code, shared with the course list */
    colors: Record<string, string>;
    ratings: Ratings;
    locked: Set<string>;
    excluded: Set<string>;
    onLock: (s: Section) => void;
    onExclude: (s: Section) => void;
    dark: boolean;
}

const DAY: Record<string, string> = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };

const tone = (r: number) => (r >= 4 ? 'good' : r >= 3 ? 'ok' : 'low');

/** RateMyProfessors average, with a dot coloured by how good it is. */
export const Rating = ({ value }: { value: number | null | undefined }) =>
    typeof value === 'number' && value > 0
        ? <span className={`rt ${tone(value)}`} title={`RateMyProfessors ${value.toFixed(1)} / 5`}>{value.toFixed(1)}</span>
        : null;

/** Week grid and section list for one candidate schedule. */
export function ResultsBrowser({ schedule, colors, ratings, locked, excluded, onLock, onExclude, dark }: Props) {
    const sections = useMemo(() => schedule.flatMap((b) => b.sections), [schedule]);
    const { events, online } = useMemo(
        () => sectionsToGridEvents(sections, {
            locked,
            onClick: onLock,
            colorOf: (s) => colors[courseKey(s)],
            extra: (s) => (s.instructor ? <div className="s"><Rating value={ratings[s.instructor]} />{s.instructor}</div> : null),
        }),
        [sections, colors, ratings, locked, onLock],
    );
    const walking = useMemo(() => walkingProblems(schedule), [schedule]);

    return (
        <>
            <style>{WEEK_GRID_CSS}</style>
            <WeekGrid events={events} dark={dark} />
            {(online.length > 0 || walking.length > 0) && (
                <div className="below">
                    {online.length > 0 && <div className="muted">Online or unscheduled: {online.map((s) => `${s.subject} ${s.number} ${s.section}`).join(', ')}</div>}
                    {walking.map((w, i) => (
                        <div className="warn" key={i}>{DAY[w.day]}, {w.from} to {w.to}: about {w.walk} min walk with only {w.gap} min between classes.</div>
                    ))}
                </div>
            )}
            <section className="sections" aria-labelledby="sections-h">
                <div className="sections-head">
                    <h2 id="sections-h">Sections in this schedule</h2>
                    <p>Lock a section to keep it in every schedule. Exclude it to never see it again.</p>
                </div>
                <ul className="sec-list">
                    {sections.map((s) => {
                        const isLocked = locked.has(s.crn);
                        return (
                            <li className={`sec ${isLocked ? 'locked' : ''}`} key={s.crn}>
                                <span className="swatch" style={{ ['--c' as string]: colors[courseKey(s)] }} />
                                <div style={{ minWidth: 0 }}>
                                    <div className="sec-code">{s.subject} {s.number} {s.section}<span className="type">{s.scheduleType}</span></div>
                                    <div className="sec-sub">{s.title}{s.instructor && <> with {s.instructor}</>}</div>
                                </div>
                                <div className="sec-meta">
                                    {s.status !== 'Open' && <span className="pill">{s.status}</span>}
                                    <Rating value={ratings[s.instructor]} />
                                    <span className="mono" title="CRN">CRN {s.crn}</span>
                                </div>
                                <div className="sec-actions">
                                    <button aria-pressed={isLocked} onClick={() => onLock(s)}>{isLocked ? 'Locked' : 'Lock'}</button>
                                    <button className="quiet" onClick={() => onExclude(s)}>{excluded.has(s.crn) ? 'Include' : 'Exclude'}</button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            </section>
        </>
    );
}
