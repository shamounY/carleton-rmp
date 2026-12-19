import { useMemo } from 'react';
import { WeekGrid, WEEK_GRID_CSS } from '../components/WeekGrid';
import { sectionsToGridEvents } from '../components/scheduleEvents';
import { Schedule, Ratings, walkingProblems } from '../shared/solver';
import { determineRatingColour } from '../content/utils';
import { Section } from '../shared/types';

interface Props {
    results: { schedule: Schedule; score: number }[];
    index: number;
    onIndex: (i: number) => void;
    ratings: Ratings;
    locked: Set<string>;
    excluded: Set<string>;
    onLock: (s: Section) => void;
    onExclude: (s: Section) => void;
    dark: boolean;
}

const DAY: Record<string, string> = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };

export function ResultsBrowser({ results, index, onIndex, ratings, locked, excluded, onLock, onExclude, dark }: Props) {
    const current = results[index];
    const sections = useMemo(() => (current ? current.schedule.flatMap((b) => b.sections) : []), [current]);
    const { events, online } = useMemo(
        () => sectionsToGridEvents(sections, {
            locked,
            onClick: onLock,
            extra: (s) => {
                const r = ratings[s.instructor];
                return (
                    <>
                        {s.instructor && (
                            <div className="s">
                                {typeof r === 'number' && r > 0 && <span className="badge" style={{ background: determineRatingColour(r) }}>{r.toFixed(1)}</span>}
                                {s.instructor}
                            </div>
                        )}
                    </>
                );
            },
        }),
        [sections, ratings, locked, onLock],
    );
    const walking = useMemo(() => (current ? walkingProblems(current.schedule) : []), [current]);

    if (!current) return null;
    return (
        <div>
            <style>{WEEK_GRID_CSS}</style>
            <div className="row space">
                <div className="row">
                    <button className="ghost" onClick={() => onIndex(Math.max(0, index - 1))} disabled={index === 0} aria-label="Previous schedule">&larr;</button>
                    <strong>{index + 1} of {results.length}</strong>
                    <button className="ghost" onClick={() => onIndex(Math.min(results.length - 1, index + 1))} disabled={index >= results.length - 1} aria-label="Next schedule">&rarr;</button>
                </div>
                <span className="muted">Score {current.score}</span>
            </div>
            <WeekGrid events={events} dark={dark} />
            {online.length > 0 && <div className="muted" style={{ margin: '6px 0' }}>Online / unscheduled: {online.map((s) => `${s.subject} ${s.number} ${s.section}`).join(', ')}</div>}
            {walking.map((w, i) => (
                <div className="warn" key={i}>Warning: {DAY[w.day]} {w.from} to {w.to}, about {w.walk} min walk with {w.gap} min between classes.</div>
            ))}
            <div className="panel" style={{ marginTop: 12 }}>
                <h2>Sections (click a block to lock; use the buttons to lock or exclude)</h2>
                {sections.map((s) => (
                    <div className="sec" key={s.crn}>
                        <span>
                            {s.subject} {s.number} {s.section} <span className="muted">{s.title} - CRN {s.crn} - {s.scheduleType} {s.instructor && `- ${s.instructor}`}{s.status !== 'Open' ? ` - ${s.status}` : ''}</span>
                        </span>
                        <span>
                            <button className="ghost small" onClick={() => onLock(s)}>{locked.has(s.crn) ? 'Unlock' : 'Lock'}</button>{' '}
                            <button className="ghost small" onClick={() => onExclude(s)}>{excluded.has(s.crn) ? 'Include' : 'Exclude'}</button>
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}
