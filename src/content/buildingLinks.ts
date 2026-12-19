import { buildingLink, findBuilding } from '../shared/buildings';

/**
 * Turns "Building: Mackenzie Building Room: 4499" text in meeting rows into a map link on the building name.
 * Unknown buildings (and "ON LINE") are left untouched.
 */
export const applyBuildingLinks = (rows: HTMLElement[]) => {
    for (const row of rows) {
        const cell = row.querySelector('td[colspan]');
        if (!cell || cell.querySelector('.ccp-map-link')) continue;
        const nodes = Array.from(cell.childNodes);
        for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            if (n.nodeType !== Node.ELEMENT_NODE || n.textContent?.trim() !== 'Building:') continue;
            const next = nodes[i + 1];
            if (!next || next.nodeType !== Node.TEXT_NODE) continue;
            const raw = next.textContent ?? '';
            const name = raw.trim();
            if (!findBuilding(name)) continue;
            const a = document.createElement('a');
            a.className = 'ccp-map-link';
            a.href = buildingLink(name);
            a.target = '_blank';
            a.rel = 'noopener';
            a.textContent = name;
            a.title = 'Open campus building page';
            const wrapper = document.createDocumentFragment();
            wrapper.append(document.createTextNode(' '), a, document.createTextNode(' '));
            cell.replaceChild(wrapper, next);
        }
    }
};
