import { parseWorksheet } from '../../shared/carleton/parseWorksheet';
import { setWorksheetSchedule, getSettings } from '../../shared/storage';
import { createToolbar } from '../toolbar';
import { termCodeFromName } from '../../shared/academicDates';

/**
 * Worksheet pages (`p_list_sections_chk`, `p_time_table_update`, `p_select_term_update`, or a search URL serving
 * the worksheet): remember the user's worksheet / registered sections for conflict checks on the search page, and
 * offer a button to open the schedule planner. Read-only: nothing on this page is clicked or submitted.
 */
export const runWorksheet = async (data = parseWorksheet(document)) => {
    // Some worksheet URLs (e.g. p_select_term_update) also serve other pages, such as the search form.
    if (!data.found) return;
    const term = data.termCode || termCodeFromName(data.termName) || '';
    if (term) await setWorksheetSchedule(term, data.sections);
    const settings = await getSettings();
    if (!settings.conflicts && !settings.filters) return;
    const toolbar = createToolbar();
    toolbar.addButton('Open in Schedule Planner', () => {
        chrome.runtime.sendMessage({ action: 'openPlanner', term: term || undefined });
    });
    toolbar.setNote(`Saved ${data.sections.length} worksheet course(s) for conflict checking. The planner never registers or drops courses.`);
};
