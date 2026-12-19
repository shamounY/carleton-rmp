import { Section, courseKey } from '../shared/types';
import { formatClock12 } from '../shared/time';
import { buildingLink } from '../shared/buildings';
import { GridEvent, colorFor } from './WeekGrid';

/** Turns sections into grid events (one per meeting day). `flagRange` marks meetings outside the term's usual dates. */
export const sectionsToGridEvents = (
    sections: Section[],
    opts: { termStart?: string; termEnd?: string; extra?: (s: Section, m: Section['meetings'][0]) => GridEvent['extra']; locked?: Set<string>; onClick?: (s: Section) => void; colorOf?: (s: Section) => string } = {},
): { events: GridEvent[]; online: Section[] } => {
    const keys = Array.from(new Set(sections.map(courseKey)));
    const events: GridEvent[] = [];
    const online: Section[] = [];
    for (const s of sections) {
        let any = false;
        s.meetings.forEach((m, i) => {
            if (m.online || m.start === null || m.end === null) return;
            any = true;
            for (const d of m.days) {
                events.push({
                    id: `${s.crn}-${i}`,
                    day: d,
                    start: m.start,
                    end: m.end,
                    title: `${s.subject} ${s.number} ${s.section}`,
                    subtitle: [`${formatClock12(m.start)}–${formatClock12(m.end)}`, m.type ?? s.scheduleType].filter(Boolean).join(' · '),
                    location: [m.building, m.room].filter(Boolean).join(' ') || undefined,
                    locationHref: m.building && m.building !== 'Online' ? buildingLink(m.building) : undefined,
                    extra: opts.extra?.(s, m),
                    color: opts.colorOf?.(s) ?? colorFor(courseKey(s), keys),
                    locked: opts.locked?.has(s.crn),
                    onClick: opts.onClick ? () => opts.onClick!(s) : undefined,
                });
            }
        });
        if (!any) online.push(s);
    }
    return { events, online };
};
