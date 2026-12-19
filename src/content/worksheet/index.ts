import { parseWorksheet } from '../../shared/carleton/parseWorksheet';
import { setWorksheetSchedule, getSettings } from '../../shared/storage';
import { createToolbar } from '../toolbar';
import { isDarkMode } from '../utils';
import { termCodeFromName } from '../../shared/academicDates';

/**
 * Worksheet pages: remember the user's worksheet / registered sections for conflict checks on the search page,
 * and offer a button to open the schedule planner. Read-only: nothing on this page is clicked or submitted.
 */
const main = async () => {
    const data = parseWorksheet(document);
    const term = data.termCode || termCodeFromName(data.termName) || '';
    if (term && data.found) await setWorksheetSchedule(term, data.sections);
    const settings = await getSettings();
    if (!settings.conflicts && !settings.filters) return;
    const toolbar = createToolbar(await isDarkMode());
    toolbar.addButton('Open in Schedule Planner', () => {
        chrome.runtime.sendMessage({ action: 'openPlanner' });
    });
    toolbar.setNote(`Saved ${data.sections.length} worksheet course(s) for conflict checking. The planner never registers or drops courses.`);
};

main();
