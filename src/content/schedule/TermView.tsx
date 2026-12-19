import { useMemo } from 'react';
import { WeekGrid } from '../../components/WeekGrid';
import { sectionsToGridEvents } from '../../components/scheduleEvents';
import { Section } from '../../shared/types';
import { AcademicTerm } from '../../shared/academicDates';
import { walkingProblems } from '../../shared/solver';

const DAY: Record<string, string> = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };
const fmt = (iso: string | null) => (iso ? iso.slice(5) : '?');

/** Full-week colour-coded view of the registered schedule, with rooms, date-range flags and walking warnings. */
export function TermView({ sections, academic, dark }: { sections: Section[]; academic: AcademicTerm | null; dark: boolean }) {
    const { events, online } = useMemo(
        () => sectionsToGridEvents(sections, {
            extra: (s, m) => (
                <>
                    {academic && m.startDate && m.endDate && (m.startDate !== academic.start || m.endDate !== academic.end) && (
                        <div className="s"><span className="w">{fmt(m.startDate)} to {fmt(m.endDate)}</span></div>
                    )}
                </>
            ),
        }),
        [sections, academic],
    );
    const walking = useMemo(() => walkingProblems([{ course: '', primary: sections[0], sections }]), [sections]);
    return (
        <div>
            <WeekGrid events={events} dark={dark} />
            {online.length > 0 && (
                <p style={{ font: '13px system-ui', margin: '8px 2px' }}>
                    Online / unscheduled: {online.map((s) => `${s.subject} ${s.number} ${s.section}`).join(', ')}
                </p>
            )}
            {walking.map((w, i) => (
                <p key={i} style={{ font: '13px system-ui', margin: '4px 2px', color: '#b45309' }}>
                    Warning: {DAY[w.day]}: {w.from} to {w.to}, about {w.walk} min walk with {w.gap} min between classes.
                </p>
            ))}
        </div>
    );
}
