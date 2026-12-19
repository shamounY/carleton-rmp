import './search.css';
import { runRmp } from './rmp';
import { getSettings, getMySchedule } from '../../shared/storage';
import { getGroups, getTermCode } from './state';
import { markConflicts, refreshMySchedule } from './conflicts';
import { mountFilterBar } from './filters';
import { addDetailsToggles } from './details';
import { addPlannerButtons } from './addToPlanner';
import { isDarkMode } from '../utils';
import { applyBuildingLinks } from '../buildingLinks';

/**
 * Entry point for the course search results page. Each feature can be switched off from the popup.
 */
const main = async () => {
    const settings = await getSettings();
    const term = getTermCode();
    const dark = await isDarkMode();
    if (dark) document.body.classList.add('ccp-dark');

    // Run the independent features; one failing must not break the RMP badges.
    const safe = async (fn: () => unknown | Promise<unknown>) => {
        try {
            await fn();
        } catch (e) {
            console.warn('[Carleton Central+]', e);
        }
    };

    // Start the RMP badges first so they appear as fast as before.
    const rmp = settings.rmp ? safe(runRmp) : Promise.resolve();

    if (settings.conflicts && term) {
        await safe(async () => {
            markConflicts(await getMySchedule(term));
            // Refresh in the background; re-mark once fresh data arrives.
            refreshMySchedule(term).then((mine) => markConflicts(mine));
        });
    }
    if (settings.filters) await safe(() => mountFilterBar(dark));
    if (settings.details) await safe(addDetailsToggles);
    if (settings.buildings) await safe(() => applyBuildingLinks(getGroups().flatMap((g) => g.rows)));
    await safe(addPlannerButtons);
    await rmp;
};

main();
