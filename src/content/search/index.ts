import './search.css';
import { runRmp } from './rmp';
import { getSettings, getMySchedule } from '../../shared/storage';
import { getGroups, getTermCode } from './state';
import { markConflicts, refreshMySchedule } from './conflicts';
import { mountFilterBar } from './filters';
import { addDetailsToggles } from './details';
import { addPlannerButtons } from './addToPlanner';
import { ensureTheme } from '../theme';
import { applyBuildingLinks } from '../buildingLinks';
import { parseWorksheet } from '../../shared/carleton/parseWorksheet';
import { runWorksheet } from '../worksheet/run';

/**
 * Entry point for the course search results page. Each feature can be switched off from the popup.
 */
const main = async () => {
    // Central can serve the worksheet from a search URL. Its table also has 5-digit CRNs, so the search parser
    // would treat its rows as sections and mount the filter bar; run the worksheet features instead.
    const worksheet = parseWorksheet(document);
    if (worksheet.found) return runWorksheet(worksheet);

    const settings = await getSettings();
    const term = getTermCode();
    ensureTheme();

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
    if (settings.filters) await safe(() => mountFilterBar());
    if (settings.details) await safe(addDetailsToggles);
    if (settings.buildings) await safe(() => applyBuildingLinks(getGroups().flatMap((g) => g.rows)));
    await safe(addPlannerButtons);
    await rmp;
};

main();
