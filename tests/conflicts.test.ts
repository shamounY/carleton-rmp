import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('markConflicts', () => {
    let getGroups: typeof import('../src/content/search/state').getGroups;
    let markConflicts: typeof import('../src/content/search/conflicts').markConflicts;
    let hasConflict: typeof import('../src/content/search/conflicts').hasConflict;

    beforeAll(async () => {
        vi.resetModules();
        document.documentElement.innerHTML = readFileSync(resolve(__dirname, 'fixtures/search-results.html'), 'utf8');
        ({ getGroups } = await import('../src/content/search/state'));
        ({ markConflicts, hasConflict } = await import('../src/content/search/conflicts'));
    });

    it('flags a clash and fully clears it on re-run', () => {
        const g = getGroups()[0];
        const clash = { ...g.section, crn: '99999', subject: 'MATH', number: '1104', section: 'A' };
        const onEvent = vi.fn();
        document.addEventListener('ccp-conflicts', onEvent);

        expect(markConflicts([clash])).toBe(1);
        expect(g.mainRow.classList.contains('ccp-conflict-row')).toBe(true);
        expect(hasConflict(g.mainRow)).toBe(true);
        expect(document.querySelector('.ccp-conflict-note')).not.toBeNull();

        expect(markConflicts([])).toBe(0);
        expect(g.mainRow.classList.contains('ccp-conflict-row')).toBe(false);
        expect(hasConflict(g.mainRow)).toBe(false);
        expect(document.querySelector('.ccp-conflict-note')).toBeNull();
        expect(onEvent).toHaveBeenCalledTimes(2);
        document.removeEventListener('ccp-conflicts', onEvent);
    });
});
