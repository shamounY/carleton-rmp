import { ReactNode, useEffect, useState } from 'react';
import { getValue, setValue } from '../shared/storage';
import { DayCode } from '../shared/types';
import { Preferences as Prefs } from '../shared/solver';
import { PlannerState } from '../shared/storage';
import { formatClock } from '../shared/time';

interface Props {
    prefs: Prefs;
    onPrefs: (p: Prefs) => void;
    planner: PlannerState;
    onPlanner: (change: (prev: PlannerState) => PlannerState) => void;
    avoidMine: boolean;
    onAvoidMine: (v: boolean) => void;
}

const WEIGHTS: [keyof Prefs, string][] = [
    ['wRating', 'Professor rating'],
    ['wDaysOff', 'Days off'],
    ['wTimeWindow', 'Stay inside time window'],
    ['wGaps', 'Few gaps'],
    ['wWalking', 'Short walks between classes'],
];

const DAY_OPTIONS: [DayCode, string][] = [['M', 'Mon'], ['T', 'Tue'], ['W', 'Wed'], ['R', 'Thu'], ['F', 'Fri']];

const toMinutes = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
};

/** Collapsible sidebar section. Closed by default; the open state is remembered. */
function Fold({ id, title, summary, children }: { id: string; title: string; summary: string; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    useEffect(() => { getValue<boolean>(`planner:open:${id}`, false).then(setOpen); }, [id]);
    return (
        <details
            className="block fold"
            open={open}
            onToggle={(e) => {
                const next = (e.currentTarget as HTMLDetailsElement).open;
                if (next !== open) { setOpen(next); setValue(`planner:open:${id}`, next); }
            }}
        >
            <summary className="block-head">
                <h2>{title}</h2>
                {!open && <span className="count">{summary}</span>}
                <svg className="chev" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6l4 4 4-4" /></svg>
            </summary>
            <div className="fold-body">{children}</div>
        </details>
    );
}

export function Preferences({ prefs, onPrefs, planner, onPlanner, avoidMine, onAvoidMine }: Props) {
    const [day, setDay] = useState<DayCode>('M');
    const [from, setFrom] = useState('08:00');
    const [to, setTo] = useState('10:00');
    const addBlock = () => {
        if (toMinutes(to) <= toMinutes(from)) return;
        onPlanner((p) => ({ ...p, unavailable: [...p.unavailable, { day, start: toMinutes(from), end: toMinutes(to) }] }));
    };
    const active = [
        planner.openOnly && 'Open only',
        avoidMine && 'Around registered',
        planner.unavailable.length && (planner.unavailable.length === 1 ? '1 blocked time' : `${planner.unavailable.length} blocked times`),
    ].filter(Boolean);
    const constraintSummary = active.length ? active.join(', ') : 'None set';
    const dayName = (d: string) => DAY_OPTIONS.find(([c]) => c === d)?.[1];
    return (
        <>
            <Fold id="prefs" title="Preferences" summary={`Classes ${formatClock(prefs.earliestStart)}–${formatClock(prefs.latestEnd)}`}>
                {WEIGHTS.map(([key, label]) => (
                    <div className="weight" key={key}>
                        <div className="weight-label">
                            <label htmlFor={key}>{label}</label>
                            <output htmlFor={key}>{prefs[key] === 0 ? 'off' : `${prefs[key]}/5`}</output>
                        </div>
                        <input id={key} type="range" min={0} max={5} value={prefs[key]} onChange={(e) => onPrefs({ ...prefs, [key]: Number(e.target.value) })} />
                    </div>
                ))}
                <div className="window">
                    <label className="field">Earliest start
                        <input type="time" value={formatClock(prefs.earliestStart)} onChange={(e) => e.target.value && onPrefs({ ...prefs, earliestStart: toMinutes(e.target.value) })} />
                    </label>
                    <label className="field">Latest end
                        <input type="time" value={formatClock(prefs.latestEnd)} onChange={(e) => e.target.value && onPrefs({ ...prefs, latestEnd: toMinutes(e.target.value) })} />
                    </label>
                </div>
            </Fold>
            <Fold id="rules" title="Constraints" summary={constraintSummary}>
                <label className="toggle">Open sections only
                    <input type="checkbox" checked={planner.openOnly} onChange={(e) => { const checked = e.target.checked; onPlanner((p) => ({ ...p, openOnly: checked })); }} />
                </label>
                <label className="toggle">Work around my registered classes
                    <input type="checkbox" checked={avoidMine} onChange={(e) => onAvoidMine(e.target.checked)} />
                </label>
                <h3 className="sub-head">Times I can't attend</h3>
                <p className="sub-note">Carleton's own list can't be imported, so add them here.</p>
                <div className="days" role="group" aria-label="Day">
                    {DAY_OPTIONS.map(([d, l]) => (
                        <button key={d} type="button" aria-pressed={day === d} aria-label={l} onClick={() => setDay(d)}>{l.slice(0, 2)}</button>
                    ))}
                </div>
                <div className="span">
                    <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
                    <span className="to">to</span>
                    <input type="time" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
                    <button onClick={addBlock} disabled={toMinutes(to) <= toMinutes(from)}>Add</button>
                </div>
                {planner.unavailable.length > 0 && (
                    <ul className="blocks">
                        {planner.unavailable.map((u, i) => (
                            <li key={i}>
                                {dayName(u.day)}&nbsp;<span className="mono">{formatClock(u.start)}–{formatClock(u.end)}</span>
                                <button
                                    aria-label={`Remove ${dayName(u.day)} ${formatClock(u.start)} to ${formatClock(u.end)}`}
                                    onClick={() => onPlanner((p) => ({ ...p, unavailable: p.unavailable.filter((_, j) => j !== i) }))}
                                >
                                    <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7m0-7l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </Fold>
        </>
    );
}
