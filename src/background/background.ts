import { getTeacherID, getTeacher, ITeacherPage } from './queries';
import { RELAY_TARGET, RelayEnvelope, RelayRequest, RelayResponse } from '../shared/relay';
import { CentralGate, GateMessage, handleGateMessage } from './centralGate';

/** One gate for every Carleton Central request the extension makes (see centralGate.ts). */
const gate = new CentralGate();

/**
 * Cache expiration time in milliseconds (7 Days)
 */
const CACHE_EXPIRATION = 7 * 24 * 60 * 60 * 1000;

/**
 * Dictionary of common name variations (formal name -> nickname/shortened name)
 */
const NAME_VARIATIONS: Record<string, string[]> = {
    "christopher": ["chris"],
    "michael": ["mike"],
    "robert": ["rob", "bob"],
    "william": ["will", "bill"],
    "thomas": ["tom"],
    "nicholas": ["nick"],
    "richard": ["rick"],
    "matthew": ["matt"],
    "jonathan": ["jon", "john"],
    "joseph": ["joe"],
    "benjamin": ["ben"],
    "samuel": ["sam"],
    "alexander": ["alex"],
    "katherine": ["kate", "kathy"],
    "elizabeth": ["liz", "beth"],
    "jennifer": ["jen"],
    "margaret": ["meg", "maggie"],
    "kimberley": ["kim"],
    "patrick": ["pat"],
    "masako": ["mako"],
    "joshua": ["josh"],
    "frederick": ["fred"],
    "donald": ["don"],
    "pamela": ["pam"]
};

/**
 * Checks if cached data is still valid
 * @param {Object} cachedData - The cached data object
 * @returns {boolean} - True if cache is valid, false otherwise
 */
const isCacheValid = (cachedData: { timestamp: number; data: any }): boolean => {
    return cachedData && (Date.now() - cachedData.timestamp) < CACHE_EXPIRATION;
}

/**
 * Gets possible name variations for a professor's name
 * @param {string} profName - The full name of the professor
 * @returns {string[]} - Array of possible name variations
 */
const getNameVariations = (profName: string): string[] => {
    const nameParts = profName.toLowerCase().split(' ');
    if (nameParts.length < 2) return [profName];
    
    const firstName = nameParts[0];
    const lastName = nameParts[nameParts.length - 1];
    const variations: string[] = [];

    // Check if we have variations for this first name
    if (NAME_VARIATIONS[firstName]) {
        // Add each variation with the last name
        NAME_VARIATIONS[firstName].forEach(variation => {
            variations.push(`${variation} ${lastName}`);
        });
    }

    // Check if the first name is a variation of a formal name
    for (const [formalName, nicknames] of Object.entries(NAME_VARIATIONS)) {
        if (nicknames.includes(firstName)) {
            variations.push(`${formalName} ${lastName}`);
        }
    }
    return variations;
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action == "fetchRating") {
        const profName = request.prof;
        
        chrome.storage.local.get(profName).then(async (result) => {
            const cachedData = result[profName];
            
            if (cachedData && isCacheValid(cachedData)) {                
                sendResponse(cachedData.data);
                return;
            }

            // Try with original name first
            const searchAndRespond = async (nameToSearch: string) => {
                try {
                    const teacherID = await getTeacherID(nameToSearch);

                    // If no matching teacher found, return null
                    if (!teacherID) {
                        return null;
                    }

                    const profInfo = await getTeacher(teacherID);
                    const dataToCache = {
                        timestamp: Date.now(),
                        data: profInfo
                    };
                    chrome.storage.local.set({ [profName]: dataToCache });
                    return profInfo;
                } catch {
                    return null;
                }
            };

            let profResult = await searchAndRespond(profName);
            
            // If original name search failed, try variations
            if (!profResult) {
                const variations = getNameVariations(profName);
                
                for (const variation of variations) {
                    profResult = await searchAndRespond(variation);
                    if (profResult) break;
                }
            }
            sendResponse(profResult);
        });
        return true;
    }
});

/**
 * Opens the schedule planner in a new tab (or focuses it if it is already open). With `term`, the planner shows
 * that term: a new tab gets it in its URL, an open planner is told to switch.
 */
const openPlanner = async (term?: string) => {
    const base = chrome.runtime.getURL('planner.html');
    const existing = await chrome.tabs.query({ url: `${base}*` });
    if (existing[0]?.id !== undefined) {
        if (term) await chrome.runtime.sendMessage({ action: 'plannerShowTerm', term }).catch(() => undefined);
        await chrome.tabs.update(existing[0].id, { active: true });
        if (existing[0].windowId !== undefined) await chrome.windows.update(existing[0].windowId, { focused: true });
        return;
    }
    await chrome.tabs.create({ url: term ? `${base}?term=${encodeURIComponent(term)}` : base });
};

/**
 * Relays a planner request to a Carleton Central tab, whose content script performs the same-origin request.
 * Responds with `no-central-tab` when the user has no Central tab open.
 */
const relayToCentral = async (request: RelayRequest): Promise<RelayResponse> => {
    const tabs = (await chrome.tabs.query({ url: 'https://central.carleton.ca/prod/*' }))
        .filter((t) => t.id !== undefined && t.status !== 'unloaded' && !t.discarded)
        // Prefer the tab the user looked at most recently.
        .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
    if (!tabs.length) {
        return { ok: false, error: 'Open Carleton Central in a tab and log in first.', code: 'no-central-tab' };
    }
    const envelope: RelayEnvelope = { target: RELAY_TARGET, request };
    let lastError = '';
    for (const tab of tabs) {
        const tabId = tab.id!;
        let res: RelayResponse | undefined;
        try {
            res = await chrome.tabs.sendMessage(tabId, envelope);
        } catch (e) {
            // Tabs opened before the extension was installed or reloaded have no relay script; inject it and retry.
            lastError = e instanceof Error ? e.message : String(e);
            if (!(await injectRelay(tabId))) continue;
            try {
                res = await chrome.tabs.sendMessage(tabId, envelope);
            } catch (e2) {
                lastError = e2 instanceof Error ? e2.message : String(e2);
                continue;
            }
        }
        if (!res) continue;
        if (res.ok && request.op === 'addToWorksheet') {
            await chrome.tabs.update(tabId, { active: true });
            if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
        }
        return res;
    }
    return { ok: false, error: `Could not reach a Carleton Central tab (${lastError || 'no answer'}). Reload the Carleton Central tab and try again.`, code: 'failed' };
};

/** Injects the relay content script (as built by crxjs, read from the manifest) into a tab. */
const injectRelay = async (tabId: number): Promise<boolean> => {
    const files = (chrome.runtime.getManifest().content_scripts ?? [])
        .find((cs) => cs.matches?.includes('https://central.carleton.ca/prod/*'))?.js;
    if (!files?.length) return false;
    try {
        await chrome.scripting.executeScript({ target: { tabId }, files });
        // Give the loader a moment to import the module and register its listener.
        await new Promise((r) => setTimeout(r, 300));
        return true;
    } catch {
        return false;
    }
};

chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.action === 'centralGate') {
        return handleGateMessage(gate, request as GateMessage, sendResponse);
    }
    if (request.action === 'openPlanner') {
        openPlanner(typeof request.term === 'string' ? request.term : undefined).then(() => sendResponse({ ok: true }));
        return true;
    }
    if (request.action === 'relay') {
        relayToCentral(request.request).then(sendResponse);
        return true;
    }
    return false;
});
