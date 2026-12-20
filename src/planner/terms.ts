import { useEffect, useState } from 'react';
import { fallbackTerms, isTermCode } from '../shared/academicDates';
import { CENTRAL_TERMS_KEY, CentralTerms, getCentralTerms } from '../shared/storage';

/**
 * Codes for the term picker: the known terms, plus the selected one when it is not among them (e.g. the planner was
 * opened from a worksheet for a term Central no longer lists), sorted oldest first.
 */
export const termOptions = (known: string[], selected: string): string[] =>
    Array.from(new Set([...known, ...(isTermCode(selected) ? [selected] : [])])).sort();

/**
 * The terms Carleton Central offers, as last seen on its term page, or a date-based guess until it has been seen.
 * `ready` turns true once stored terms have been read. Follows updates made while the planner is open.
 */
export const useCentralTerms = (): { codes: string[]; ready: boolean } => {
    const [state, setState] = useState<{ codes: string[]; ready: boolean }>(() => ({ codes: fallbackTerms(), ready: false }));
    useEffect(() => {
        let stale = false;
        getCentralTerms().then((t) => {
            if (!stale) setState({ codes: t?.codes.length ? t.codes : fallbackTerms(), ready: true });
        });
        if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return () => { stale = true; };
        const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
            const next = changes[CENTRAL_TERMS_KEY]?.newValue as CentralTerms | undefined;
            if (area === 'local' && next?.codes.length) setState({ codes: next.codes, ready: true });
        };
        chrome.storage.onChanged.addListener(onChange);
        return () => {
            stale = true;
            chrome.storage.onChanged.removeListener(onChange);
        };
    }, []);
    return state;
};
