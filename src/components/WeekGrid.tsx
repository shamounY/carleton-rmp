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
    /** Compact time ("1:35–2:25") and room ("LA C264"), shown on one line when the block is too short for the full lines */
    shortTime?: string;
    shortLocation?: string;
    /** extra lines such as room links, rating badge or warnings */
    extra?: ReactNode;
    color: string;
    locked?: boolean;
    onClick?: () => void;
}

const DAY_LABEL: Record<DayCode, string> = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };

/** Course colours. Kept clear of pure red, which the planner reserves for actions and locks. */
const PALETTE = ['#3566d6', '#d3622b', '#2a8a5c', '#8a4fc4', '#c43c72', '#13808f', '#a57a12', '#5a5fd6', '#b3492f', '#4e7d2a'];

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

/** Block height needed for the title, subtitle and location lines at full size (padding 12 + title 16 + 2 × (line 15 + gap 2)). */
const FULL_MIN_HEIGHT = 62;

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
                        {events.filter((e) => e.day === d).map((e) => {
                            const height = Math.max(22, top(e.end) - top(e.start) - 3);
                            const compact = height < FULL_MIN_HEIGHT && !!e.shortTime;
                            const location = compact ? e.shortLocation : e.location;
                            return (
                            <div
                                key={e.id + e.day}
                                className={`wg-ev ${e.locked ? 'locked' : ''}`}
                                style={{ top: top(e.start) + 1, height, ['--ev' as string]: e.color }}
                                role={e.onClick ? 'button' : undefined}
                                tabIndex={e.onClick ? 0 : undefined}
                                onClick={e.onClick}
                                onKeyDown={(ev) => { if (e.onClick && (ev.key === 'Enter' || ev.key === ' ')) e.onClick(); }}
                                title={[e.title, e.subtitle, e.location].filter(Boolean).join('\n')}
                            >
                                <div className="t">
                                    <span>{e.title}</span>
                                    {e.locked && (
                                        <svg className="lock" role="img" aria-label="Locked" width="11" height="11" viewBox="0 0 16 16" fill="currentColor">
                                            <path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2h.5A1.5 1.5 0 0 1 13.5 8.5v5A1.5 1.5 0 0 1 12 15H4a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 4 7h.5Zm1.75 0h3.5V5a1.75 1.75 0 0 0-3.5 0v2Z" />
                                        </svg>
                                    )}
                                </div>
                                {!compact && e.subtitle && <div className="s">{e.subtitle}</div>}
                                {(compact || location) && (
                                    <div className="s">
                                        {compact && e.shortTime}
                                        {compact && location && ' · '}
                                        {location && (e.locationHref
                                            ? <a href={e.locationHref} target="_blank" rel="noopener noreferrer" onClick={(ev) => ev.stopPropagation()}>{location}</a>
                                            : location)}
                                    </div>
                                )}
                                {e.extra}
                            </div>
                            );
                        })}
                    </div>
                ))}
            </div>
        </div>
    );
}
