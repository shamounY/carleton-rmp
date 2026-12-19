/** RateMyProfessors data for one professor, as returned by the background worker. */
export interface ProfessorRating {
    avgRating: number | string;
    avgDifficulty?: number | string | null;
    wouldTakeAgainPercent?: number | null;
    numRatings?: number | null;
    legacyId?: number | string;
}

/**
 * Fetches the rating for a professor by sending a message to the Chrome extension runtime.
 * @param profName - The name of the professor to fetch the rating for
 * @returns A Promise that resolves to the professor's rating, or null when none was found
 */
export const getProfessorRating = async (profName: string): Promise<ProfessorRating | null> => {
    const rating = await chrome.runtime.sendMessage({
        action: 'fetchRating',
        prof: profName,
    });
    return rating ?? null;
};

/** Tone class for a rating out of 5: good (4+), ok (3 to 3.9) or low. */
export const ratingTone = (rating: number) => (rating >= 4 ? 'good' : rating >= 3 ? 'ok' : 'low');
