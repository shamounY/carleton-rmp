import { createToolbar } from '../toolbar';
import { isDarkMode } from '../utils';

/**
 * Exam schedule pages (`pkg_exam_class_list.*`).
 *
 * STUB: exams for Fall 2026 were not posted when this was written, so the markup of `p_exam_list` has not
 * been observed and no parser exists yet. Once exams are posted, capture the page as a fixture, write a parser,
 * and reuse `sectionsToIcs`-style single events here. Until then the button is shown disabled.
 */
const main = async () => {
    if (!/p_exam_list/.test(location.pathname)) return;
    const toolbar = createToolbar(await isDarkMode());
    const btn = toolbar.addButton('Add exams to calendar', () => undefined);
    btn.disabled = true;
    toolbar.setNote('Exam export is not available yet: exams have not been posted, so the page layout is unknown.');
};

main();
