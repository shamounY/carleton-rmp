# Privacy Policy — Carleton Central+

_Last updated: December 19, 2026_

Carleton Central+ is a browser extension that adds RateMyProfessors ratings, a schedule planner, calendar export and search filters to Carleton Central. This policy explains what data the extension handles and where it goes.

**Summary:** the extension has no servers of its own, does not collect analytics, and does not sell or share your data. Everything it saves stays in your browser.

## Data stored on your device

The extension uses Chrome's local extension storage (`chrome.storage.local`) to save:

- **Your settings**: which features are turned on and your light or dark theme choice.
- **Planner data**: the courses you add to the planner, the course sections it looks up, and your planner preferences (locked or excluded sections, times you're unavailable, the open-sections-only option).
- **Course information from Carleton Central**: course sections, course details and your registered courses for a term, read from Central pages you open. This is used to show the planner, detect schedule conflicts and build calendar exports.
- **Cached professor ratings**: ratings fetched from RateMyProfessors, saved so the same professor doesn't have to be looked up again.

This data never leaves your browser. The developer cannot see it. To delete it all, remove the extension or clear its data in Chrome.

Calendar exports (`.ics` files) are created in your browser and downloaded straight to your computer.

## Data sent to third parties

- **RateMyProfessors** (`ratemyprofessors.com`): to show ratings, the extension sends the professor names listed on Carleton Central search results to RateMyProfessors' public API. It sends no information about you. RateMyProfessors' own [privacy policy](https://www.ratemyprofessors.com/privacy) applies to those requests.
- **Carleton Central** (`central.carleton.ca`): the extension reads Central pages and makes requests to Central (for example, to look up course sections) using the session you're already logged in with. These requests go only to Carleton's own servers, the same as using Central yourself. The extension never reads, stores or sends your Carleton username or password.

## What the extension does not do

- It does not collect analytics, usage statistics or crash reports.
- It does not track your browsing. It only runs on `central.carleton.ca` pages.
- It does not sell, rent or transfer your data to anyone.
- It does not use your data for advertising or credit decisions, or for any purpose unrelated to its features.

## Permissions

- `storage`: saves the data described above on your device.
- `tabs` and `scripting`: find an open Carleton Central tab and send planner requests through it, so that Central doesn't log you out.
- Host access to `central.carleton.ca` and `ratemyprofessors.com`: needed for the features described above.

## Changes

If this policy changes, the updated version will be posted here with a new "Last updated" date.

## Contact

For questions about this policy, open an issue at https://github.com/shamounY/carleton-central-plus/issues.
