/**
 * Hand-curated table of Carleton buildings as they are spelled on Carleton Central.
 * Names/links: https://carleton.ca/campus/buildings/ (retrieved October 2026).
 * Coordinates are APPROXIMATE (tens of metres to ~100 m) and only used for walking-time estimates.
 * Codes are the short names commonly used on campus; entries without an official code use a short guess.
 */
export interface Building {
    name: string;
    code: string;
    lat: number;
    lon: number;
    /** Slug on carleton.ca/campus/buildings/ */
    slug: string;
    /** Extra spellings used by Central */
    aliases?: string[];
}

export const BUILDINGS: Building[] = [
    { name: 'Mackenzie Building', code: 'ME', lat: 45.3826, lon: -75.6968, slug: 'mackenzie-engineering-building', aliases: ['Mackenzie Engineering Building'] },
    { name: "St. Patrick's Building", code: 'SP', lat: 45.3858, lon: -75.6958, slug: 'st-patricks-building', aliases: ['St Patricks Building', "Saint Patrick's Building"] },
    { name: 'Azrieli Theatre', code: 'AT', lat: 45.3831, lon: -75.6975, slug: 'azrieli-theatre' },
    { name: 'Azrieli Pavilion', code: 'AP', lat: 45.3833, lon: -75.6968, slug: 'azrieli-pavilion' },
    { name: 'Richcraft Hall', code: 'RB', lat: 45.3840, lon: -75.6962, slug: 'richcraft-hall' },
    { name: 'Nicol Building', code: 'NI', lat: 45.3866, lon: -75.6946, slug: 'nicol-building' },
    { name: 'Herzberg Laboratories', code: 'HP', lat: 45.3836, lon: -75.6959, slug: 'herzberg-laboratories', aliases: ['Herzberg Building'] },
    { name: 'Southam Hall', code: 'SA', lat: 45.3855, lon: -75.6966, slug: 'southam-hall' },
    { name: 'Loeb Building', code: 'LA', lat: 45.3851, lon: -75.6961, slug: 'loeb-building' },
    { name: 'Tory Building', code: 'TB', lat: 45.3850, lon: -75.6975, slug: 'tory-building' },
    { name: 'Paterson Hall', code: 'PA', lat: 45.3862, lon: -75.6957, slug: 'paterson-hall' },
    { name: 'Dunton Tower', code: 'DT', lat: 45.3846, lon: -75.6971, slug: 'dunton-tower' },
    { name: 'Steacie Building', code: 'SC', lat: 45.3835, lon: -75.6953, slug: 'steacie-building' },
    { name: 'Canal Building', code: 'CB', lat: 45.3822, lon: -75.6985, slug: 'canal-building' },
    { name: 'Architecture Building', code: 'AA', lat: 45.3825, lon: -75.6978, slug: 'architecture-building' },
    { name: 'Minto CASE', code: 'MC', lat: 45.3818, lon: -75.6960, slug: 'minto-case', aliases: ['Minto Centre for Advanced Studies in Engineering'] },
    { name: 'H.H.J. Nesbitt Biology Building', code: 'NB', lat: 45.3828, lon: -75.6949, slug: 'h-h-j-nesbitt-biology-building', aliases: ['Nesbitt Biology Building', 'Nesbitt Building'] },
    { name: 'Health Sciences Building', code: 'HS', lat: 45.3842, lon: -75.6944, slug: 'health-sciences-building' },
    { name: 'Social Sciences Research Building', code: 'SR', lat: 45.3860, lon: -75.6969, slug: 'social-sciences-research-building' },
    { name: 'MacOdrum Library', code: 'MD', lat: 45.3855, lon: -75.6976, slug: 'macodrum-library' },
    { name: 'Visualization and Simulation Building', code: 'VSIM', lat: 45.3816, lon: -75.6954, slug: 'visualization-and-simulation-building' },
    { name: 'Human Computer Interaction', code: 'HCI', lat: 45.3820, lon: -75.6948, slug: 'human-computer-interaction-hci', aliases: ['Human Computer Interaction (HCI)'] },
    { name: 'Athletics', code: 'AC', lat: 45.3868, lon: -75.6988, slug: 'athletics-physical-recreation-centre', aliases: ['Physical Recreation Centre', 'Athletics (Physical Recreation Centre)'] },
    { name: 'Nideyinàn', code: 'ND', lat: 45.3847, lon: -75.6948, slug: 'nideyinan', aliases: ['Nideyinan'] },
    { name: 'Carleton Technology and Training Centre', code: 'CT', lat: 45.3794, lon: -75.6992, slug: 'carleton-technology-and-training-centre' },
    { name: 'Teraanga Commons', code: 'TC', lat: 45.3873, lon: -75.6969, slug: 'teraanga-commons' },
];

const normName = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const INDEX = new Map<string, Building>();
for (const b of BUILDINGS) {
    INDEX.set(normName(b.name), b);
    for (const a of b.aliases ?? []) INDEX.set(normName(a), b);
}

/** Looks up a building by the name shown on Carleton Central. */
export const findBuilding = (name: string): Building | null => {
    const key = normName(name);
    if (!key) return null;
    return INDEX.get(key) ?? null;
};

/** Short code ("ME") for a building name, or the name itself when unknown. */
export const buildingCode = (name: string): string => findBuilding(name)?.code ?? name;

/** carleton.ca building page for a name, or a campus-map search link when the building is not in the table. */
export const buildingLink = (name: string): string => {
    const b = findBuilding(name);
    return b
        ? `https://carleton.ca/campus/buildings/${b.slug}/`
        : `https://www.google.com/maps/search/${encodeURIComponent(`${name} Carleton University Ottawa`)}`;
};

const haversineMeters = (a: Building, b: Building) => {
    const R = 6371000;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
};

/** Approximate walking time in minutes between two buildings, or null when either is unknown/identical. */
export const walkMinutes = (from: string, to: string): number | null => {
    const a = findBuilding(from);
    const b = findBuilding(to);
    if (!a || !b || a === b) return null;
    // 1.25 m/s walking speed with a 1.3 detour factor for paths and stairs
    return Math.max(1, Math.round((haversineMeters(a, b) * 1.3) / 1.25 / 60));
};
