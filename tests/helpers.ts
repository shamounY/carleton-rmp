import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Loads a fixture from tests/fixtures as a parsed Document. */
export const loadFixture = (name: string): Document => {
    const html = readFileSync(resolve(__dirname, 'fixtures', name), 'utf8');
    return new DOMParser().parseFromString(html, 'text/html');
};
