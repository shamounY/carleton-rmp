import { getGroups } from './state';
import { getMySchedule, setRegisteredSchedule, mergeSchedules, getRegisteredAt } from '../../shared/storage';
import { overlap, describeMeeting } from '../../shared/time';
import { Section } from '../../shared/types';
import { getCentralClient } from '../../shared/carleton/fetchSections';

/** The search page re-reads the Detail Schedule at most this often (the planner's Import always does). */
export const REFRESH_INTERVAL_MS = 10 * 60 * 1000;

export { mergeSchedules };

/**
 * Refreshes the registered schedule from the Detail Schedule page, unless it was refreshed in the last
 * REFRESH_INTERVAL_MS (fewer requests means less chance of colliding with the user's own page loads).
 * Failures keep what is stored.
 */
export const refreshMySchedule = async (term: string, now = Date.now()): Promise<Section[]> => {
    if (now - (await getRegisteredAt(term)) < REFRESH_INTERVAL_MS) return getMySchedule(term);
    try {
        const registered = await getCentralClient().fetchDetailSchedule(term);
        await setRegisteredSchedule(term, registered);
    } catch {
        // keep stored data
    }
    return getMySchedule(term);
};

/**
 * Flags sections that overlap anything in the user's schedule: red left border plus a note on the meeting row.
 * Online sections never conflict.
 */
export const markConflicts = (mine: Section[]): number => {
    let count = 0;
    for (const group of getGroups()) {
        group.mainRow.classList.remove('ccp-conflict-row');
        delete group.mainRow.dataset.ccpConflict;
        group.rows.forEach((r) => r.querySelectorAll('.ccp-conflict-note').forEach((n) => n.remove()));
        const hits: string[] = [];
        for (const other of mine) {
            if (other.crn === group.section.crn) continue;
            for (const m of group.section.meetings) {
                const clash = other.meetings.find((o) => overlap(m, o));
                if (clash) {
                    hits.push(`${other.subject} ${other.number} ${other.section} (${describeMeeting(clash)})`);
                    break;
                }
            }
        }
        if (!hits.length) continue;
        count++;
        group.mainRow.classList.add('ccp-conflict-row');
        group.mainRow.dataset.ccpConflict = '1';
        const target = group.rows[1]?.cells[1] ?? group.mainRow.cells[group.mainRow.cells.length - 1];
        const note = document.createElement('div');
        note.className = 'ccp-conflict-note';
        note.textContent = `Conflicts with ${hits.slice(0, 2).join(', ')}${hits.length > 2 ? ` +${hits.length - 2} more` : ''}`;
        target.appendChild(note);
    }
    document.dispatchEvent(new CustomEvent('ccp-conflicts'));
    return count;
};

export const hasConflict = (row: HTMLElement) => row.dataset.ccpConflict === '1';
