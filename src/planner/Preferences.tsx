import { useState } from 'react';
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

export function Preferences({ prefs, onPrefs, planner, onPlanner, avoidMine, onAvoidMine }: Props) {
    const [day, setDay] = useState<DayCode>('M');
    const [from, setFrom] = useState('08:00');
    const [to, setTo] = useState('10:00');
    const addBlock = () => {
        if (toMinutes(to) <= toMinutes(from)) return;
        onPlanner((p) => ({ ...p, unavailable: [...p.unavailable, { day, start: toMinutes(from), end: toMinutes(to) }] }));
    };
    return (
        <>
            <div className="panel">
                <h2>Preferences</h2>
                {WEIGHTS.map(([key, label]) => (
                    <div className="slider" key={key}>
                        <label htmlFor={key}>{label}</label>
                        <input id={key} type="range" min={0} max={5} value={prefs[key]} onChange={(e) => onPrefs({ ...prefs, [key]: Number(e.target.value) })} />
                        <span>{prefs[key]}</span>
                    </div>
                ))}
                <div className="row">
                    <label>Earliest start <input type="time" value={formatClock(prefs.earliestStart)} onChange={(e) => e.target.value && onPrefs({ ...prefs, earliestStart: toMinutes(e.target.value) })} /></label>
                </div>
                <div className="row">
                    <label>Latest end <input type="time" value={formatClock(prefs.latestEnd)} onChange={(e) => e.target.value && onPrefs({ ...prefs, latestEnd: toMinutes(e.target.value) })} /></label>
                </div>
            </div>
            <div className="panel">
                <h2>Constraints</h2>
                <label className="row"><input type="checkbox" checked={planner.openOnly} onChange={(e) => { const checked = e.target.checked; onPlanner((p) => ({ ...p, openOnly: checked })); }} /> Open sections only</label>
                <label className="row"><input type="checkbox" checked={avoidMine} onChange={(e) => onAvoidMine(e.target.checked)} /> Avoid my registered classes</label>
                <div className="muted" style={{ marginTop: 6 }}>Unavailable times (Carleton's own list cannot be imported, so enter them here)</div>
                <div className="row">
                    <select value={day} onChange={(e) => setDay(e.target.value as DayCode)} aria-label="Day">
                        {DAY_OPTIONS.map(([d, l]) => <option key={d} value={d}>{l}</option>)}
                    </select>
                    <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
                    <input type="time" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
                    <button className="small" onClick={addBlock}>Add</button>
                </div>
                {planner.unavailable.map((u, i) => (
                    <div className="course" key={i}>
                        <span>{DAY_OPTIONS.find(([d]) => d === u.day)?.[1]} {formatClock(u.start)}-{formatClock(u.end)}</span>
                        <button className="ghost small" onClick={() => onPlanner((p) => ({ ...p, unavailable: p.unavailable.filter((_, j) => j !== i) }))}>Remove</button>
                    </div>
                ))}
            </div>
        </>
    );
}
