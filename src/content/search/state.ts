import { SectionGroup, parseSearchResults } from '../../shared/carleton/parseSearchResults';

let groups: SectionGroup[] | null = null;

/** Parsed section groups of the current page (parsed once; row references stay valid when rows are moved). */
export const getGroups = (): SectionGroup[] => {
    if (!groups) groups = parseSearchResults(document);
    return groups;
};

/** Term code of the results page (hidden form field). */
export const getTermCode = (): string => document.querySelector<HTMLInputElement>('input[name="term_code"]')?.value ?? '';
