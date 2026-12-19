import { ReactNode } from 'react';
import { DayCode, DAY_CODES } from '../shared/types';
import { formatClock12 } from '../shared/time';
import cssText from './WeekGrid.css?inline';

export interface GridEvent {
    id: string;
    day: DayCode;
    /** minutes since midnight */
    start: number;
    end: number;
    title: string;
    subtitle?: string;
    /** building + room, shown as a map link when locationHref is set */
    location?: string;
    locationHref?: string;
    /** extra lines such as room links, rating badge or warnings */
    extra?: ReactNode;
    color: string;
    locked?: boolean;
    onClick?: () => void;
}

const DAY_LABEL: Record<DayCode, string> = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };

const PALETTE = ['#2f6fed', '#d9480f', '#2b8a3e', '#9c36b5', '#c2255c', '#0b7285', '#a16207', '#5f3dc4', '#e03131', '#087f5b'];

/** Stable colour for a course key within a list of keys. */
export const colorFor = (key: string, keys: string[]): string => PALETTE[Math.max(0, keys.indexOf(key)) % PALETTE.length];

/** CSS needed by WeekGrid when it is rendered outside a component that already bundles it. */
export const WEEK_GRID_CSS: string = cssText;

interface Props {
    events: GridEvent[];
    dark?: boolean;
    hourHeight?: number;
}

/** Weekly timetable grid (Mon-Fri, plus Sat/Sun only when they have events). */
/** Vertical breathing room above the first and below the last hour line, so edge labels are not clipped. */
const PAD = 12;

export function WeekGrid({ events, dark = false, hourHeight = 72 }: Props) {
    const weekend = events.some((e) => e.day === 'S' || e.day === 'U');
    const days = DAY_CODES.slice(0, weekend ? 7 : 5);
    const startHour = events.length ? Math.floor(Math.min(...events.map((e) => e.start)) / 60) : 8;
    const endHour = events.length ? Math.min(24, Math.ceil(Math.max(...events.map((e) => e.end)) / 60)) : 18;
    const hours = Math.max(1, endHour - startHour);
    const hoursList = Array.from({ length: hours + 1 }, (_, i) => startHour + i);
    const top = (mins: number) => PAD + ((mins - startHour * 60) / 60) * hourHeight;

    return (
        <div className={`wg ${dark ? 'dark' : ''}`} style={{ ['--wg-days' as string]: days.length, ['--wg-hour' as string]: `${hourHeight}px`, ['--wg-pad' as string]: `${PAD}px` }}>
            <div className="wg-head">
                <div />
                {days.map((d) => <div key={d}>{DAY_LABEL[d]}</div>)}
            </div>
            {events.length === 0 && <div className="wg-empty">Nothing to show yet.</div>}
            <div className="wg-body" style={{ height: hours * hourHeight + PAD * 2, display: events.length ? 'grid' : 'none' }}>
                <div className="wg-times">
                    {hoursList.map((h) => (
                        <div key={h} className="wg-time" style={{ top: PAD + (h - startHour) * hourHeight }}>{formatClock12(h * 60).replace(':00', '')}</div>
                    ))}
                </div>
                {days.map((d) => (
                    <div key={d} className="wg-col">
                        {events.filter((e) => e.day === d).map((e) => (
                            <div
                                key={e.id + e.day}
                                className={`wg-ev ${e.locked ? 'locked' : ''}`}
                                style={{ top: top(e.start) + 1, height: Math.max(22, top(e.end) - top(e.start) - 3), background: e.color }}
                                role={e.onClick ? 'button' : undefined}
                                tabIndex={e.onClick ? 0 : undefined}
                                onClick={e.onClick}
                                onKeyDown={(ev) => { if (e.onClick && (ev.key === 'Enter' || ev.key === ' ')) e.onClick(); }}
                                title={[e.title, e.subtitle, e.location].filter(Boolean).join('\n')}
                            >
                                <div className="t">
                                    <span>{e.title}</span>
                                    {e.locked && <span className="lock" aria-label="Locked">🔒</span>}
                                </div>
                                {e.subtitle && <div className="s">{e.subtitle}</div>}
                                {e.location && (
                                    <div className="s">
                                        {e.locationHref
                                            ? <a href={e.locationHref} target="_blank" rel="noopener noreferrer" onClick={(ev) => ev.stopPropagation()}>{e.location}</a>
                                            : e.location}
                                    </div>
                                )}
                                {e.extra}
                            </div>
                        ))}
                    </div>
                ))}
            </div>
        </div>
    );
}
